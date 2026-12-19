/**
 * The durable queue: enqueue, drain, pendingCount, onPendingChange, plus
 * the recovery sweep. This is the trickiest part of M3, so here's the
 * plain-language version of what it does:
 *
 * - `enqueue(job)` puts one answer in line to be checked. It only
 *   promises the job is *saved* — not that it's been checked yet.
 * - Behind the scenes, a worker picks jobs off that line and runs them
 *   through the pipeline (bank -> cache -> AI, see pipeline.ts) to get a
 *   verdict, then writes that verdict down in a fixed order: the
 *   database first (the permanent record), then Redis's "verdicts" hash
 *   (what the game server reads), then — only if the verdict is
 *   "pending" — adds it to the review queue and tells anyone listening
 *   that the queue just grew.
 * - If checking an answer fails (a network blip, say), the queue retries
 *   it a few times by itself. If it still can't get an answer after all
 *   retries, we don't lose the submission — it becomes "pending" so a
 *   human host sees it, same as any other uncertain case.
 * - `drain(questionId)` is "wait until this question is fully checked."
 *   It's true once two things are both true: nothing is still queued or
 *   running for that question, AND every submission in the database has
 *   a verdict written for it. Checking the database (not just "is the
 *   queue empty") protects against a case where the server restarted
 *   mid-check and lost track of something in memory.
 * - The recovery sweep is the safety net for that exact restart case: it
 *   periodically asks the database "which submissions have no verdict
 *   yet?" and re-queues just those, so nothing is left behind forever.
 */
import { IRepo, Verdict } from './_contract';
import { JobQueue } from './jobQueue';

export interface VerificationJob {
  submissionId: string;
  roundId: string;
  questionId: string;
  playerId: string;
  raw: string;
  normalized: string;
}

export interface QueueRedis {
  hset(key: string, field: string, value: string): Promise<unknown>;
  sadd(key: string, member: string): Promise<unknown>;
  scard(key: string): Promise<number>;
}

export interface VerificationQueue {
  enqueue(job: VerificationJob): Promise<void>;
  drain(questionId: string): Promise<void>;
  pendingCount(questionId: string): Promise<number>;
  onPendingChange(cb: (questionId: string, count: number) => void): void;
  /** Finds submissions with no verdict yet for this question and
   * re-enqueues them (skipping ones already queued/running). Safe to
   * call repeatedly — enqueue() is idempotent on submissionId. */
  recoverySweep(questionId: string): Promise<void>;
  /** Runs recoverySweep() for every id `questionIds()` returns, every
   * `intervalMs` (default 30s), until stopRecoverySweep() is called. */
  startRecoverySweep(questionIds: () => string[], intervalMs?: number): void;
  stopRecoverySweep(): void;
}

export function createVerificationQueue(deps: {
  repo: IRepo;
  redis: QueueRedis;
  jobQueue: JobQueue<VerificationJob>;
  verifyAnswer: (job: VerificationJob) => Promise<Verdict>;
}): VerificationQueue {
  // questionId -> submissionIds currently queued or running. This is how
  // drain() knows "nothing in flight" without asking the job queue itself
  // (which has no concept of "question"). It resets on restart, which is
  // fine: the recovery sweep re-populates it for anything genuinely
  // unfinished.
  const inFlight = new Map<string, Set<string>>();
  const pendingListeners: ((questionId: string, count: number) => void)[] = [];

  function trackStart(questionId: string, submissionId: string) {
    let set = inFlight.get(questionId);
    if (!set) {
      set = new Set();
      inFlight.set(questionId, set);
    }
    set.add(submissionId);
  }

  function trackEnd(questionId: string, submissionId: string) {
    inFlight.get(questionId)?.delete(submissionId);
  }

  async function writeVerdict(job: VerificationJob, verdict: Verdict): Promise<void> {
    // Order matters (plan Phase 4): database first (durable source of
    // truth), then the Redis hot-state hash, then the review set, then
    // listeners — so nobody ever observes a pending-count bump before
    // the verdict it describes actually exists.
    await deps.repo.saveVerdict({ submissionId: job.submissionId, verdict });
    await deps.redis.hset(`q:${job.questionId}:verdicts`, job.playerId, JSON.stringify(verdict));
    if (verdict.status === 'pending') {
      await deps.redis.sadd(`q:${job.questionId}:pending`, job.normalized);
      const count = await deps.redis.scard(`q:${job.questionId}:pending`);
      for (const cb of pendingListeners) cb(job.questionId, count);
    }
  }

  deps.jobQueue.onJob(async (job) => {
    const verdict = await deps.verifyAnswer(job); // throwing here triggers the queue's own retry
    await writeVerdict(job, verdict);
    trackEnd(job.questionId, job.submissionId);
  });

  deps.jobQueue.onDead(async (job) => {
    // Retries exhausted. Never silently "invalid" — same rule as any
    // other AI/infrastructure failure (A13 #4 / decide.ts).
    const verdict: Verdict = {
      status: 'pending',
      answerId: null,
      confidence: 0,
      source: 'llm',
      suggestedCanonical: null,
    };
    await writeVerdict(job, verdict);
    trackEnd(job.questionId, job.submissionId);
  });

  async function enqueue(job: VerificationJob): Promise<void> {
    trackStart(job.questionId, job.submissionId);
    try {
      await deps.jobQueue.enqueue(job.submissionId, job);
    } catch (err) {
      trackEnd(job.questionId, job.submissionId);
      throw err;
    }
  }

  async function drain(questionId: string): Promise<void> {
    for (;;) {
      const nothingInFlight = (inFlight.get(questionId)?.size ?? 0) === 0;
      if (nothingInFlight) {
        const [submissions, verdicts] = await Promise.all([
          deps.repo.getSubmissions(questionId),
          deps.repo.getVerdicts(questionId),
        ]);
        const verdictBySubmission = new Set(verdicts.map((v) => v.submissionId));
        const allHaveVerdicts = submissions.every((s) => verdictBySubmission.has(s.submissionId));
        if (allHaveVerdicts) return;
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }

  async function pendingCount(questionId: string): Promise<number> {
    return deps.redis.scard(`q:${questionId}:pending`);
  }

  function onPendingChange(cb: (questionId: string, count: number) => void) {
    pendingListeners.push(cb);
  }

  async function recoverySweep(questionId: string): Promise<void> {
    // IRepo (A6) has no direct "unverified submissions" query yet — see
    // NOTES_FOR_TEAM.md #1 for the getUnverifiedSubmissions() ask. Until
    // then, this compares getSubmissions vs getVerdicts per question,
    // which is correct, just O(submissions) instead of indexed.
    const [submissions, verdicts] = await Promise.all([
      deps.repo.getSubmissions(questionId),
      deps.repo.getVerdicts(questionId),
    ]);
    const verdictBySubmission = new Set(verdicts.map((v) => v.submissionId));
    const inFlightForQuestion = inFlight.get(questionId);

    for (const s of submissions) {
      if (verdictBySubmission.has(s.submissionId)) continue;
      if (inFlightForQuestion?.has(s.submissionId)) continue;
      await enqueue({
        submissionId: s.submissionId,
        roundId: s.roundId,
        questionId,
        playerId: s.playerId,
        raw: s.raw,
        normalized: s.normalized,
      });
    }
  }

  let sweepTimer: ReturnType<typeof setInterval> | null = null;
  function startRecoverySweep(questionIds: () => string[], intervalMs = 30_000) {
    stopRecoverySweep();
    sweepTimer = setInterval(() => {
      for (const questionId of questionIds()) void recoverySweep(questionId);
    }, intervalMs);
  }
  function stopRecoverySweep() {
    if (sweepTimer) clearInterval(sweepTimer);
    sweepTimer = null;
  }

  return { enqueue, drain, pendingCount, onPendingChange, recoverySweep, startRecoverySweep, stopRecoverySweep };
}

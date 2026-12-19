/**
 * The host review methods: getPendingGroups (what to show the host),
 * approve/reject (what happens when the host decides). These are the
 * other half of IVerification — queue.ts puts things into the pending
 * set, this file is how they come back out.
 *
 * Both approve() and reject() check whether the normalized answer is
 * still in the pending set before doing anything, so a host
 * double-clicking the same button twice only does the work once (the
 * second call is a no-op). This guards the common case; it is not a
 * full distributed lock — truly simultaneous double-clicks racing at the
 * database level would need a transaction in the real repo (M6).
 */
import { IRepo, Verdict, verdictCacheKey } from './_contract';
import { PendingGroup } from './_contract';

export interface ReviewRedis {
  smembers(key: string): Promise<string[]>;
  sismember(key: string, member: string): Promise<boolean>;
  srem(key: string, member: string): Promise<unknown>;
  hset(key: string, field: string, value: string): Promise<unknown>;
  set(key: string, value: string): Promise<unknown>;
}

export interface ReviewMethods {
  getPendingGroups(questionId: string): Promise<PendingGroup[]>;
  approve(questionId: string, normalized: string, target: { answerId: string } | { newCanonical: string }): Promise<void>;
  reject(questionId: string, normalized: string): Promise<void>;
}

export function createReview(deps: { repo: IRepo; redis: ReviewRedis; validatorVersion: string }): ReviewMethods {
  async function getPendingGroups(questionId: string): Promise<PendingGroup[]> {
    const normalizedList = await deps.redis.smembers(`q:${questionId}:pending`);
    const [submissions, verdicts] = await Promise.all([
      deps.repo.getSubmissions(questionId),
      deps.repo.getVerdicts(questionId),
    ]);
    const verdictBySubmission = new Map(verdicts.map((v) => [v.submissionId, v.verdict]));

    return normalizedList.map((normalized) => {
      const matching = submissions.filter((s) => s.normalized === normalized);
      const rawExamples = [...new Set(matching.map((s) => s.raw))].slice(0, 3);
      const playerCount = new Set(matching.map((s) => s.playerId)).size;

      let suggestedCanonical: string | null = null;
      let confidence = 0;
      for (const s of matching) {
        const verdict = verdictBySubmission.get(s.submissionId);
        if (verdict?.status === 'pending') {
          if (verdict.suggestedCanonical) suggestedCanonical = verdict.suggestedCanonical;
          confidence = Math.max(confidence, verdict.confidence);
        }
      }

      return { normalized, rawExamples, playerCount, suggestedCanonical, confidence };
    });
  }

  async function rewriteMatchingVerdicts(questionId: string, normalized: string, verdict: Verdict): Promise<void> {
    const submissions = await deps.repo.getSubmissions(questionId);
    for (const s of submissions) {
      if (s.normalized !== normalized) continue;
      await deps.repo.saveVerdict({ submissionId: s.submissionId, verdict });
      await deps.redis.hset(`q:${questionId}:verdicts`, s.playerId, JSON.stringify(verdict));
    }
  }

  async function finalizeReview(questionId: string, normalized: string, verdict: Verdict): Promise<void> {
    await rewriteMatchingVerdicts(questionId, normalized, verdict);
    await deps.redis.srem(`q:${questionId}:pending`, normalized);

    // Both approve and reject are completed decisions — cache them, same
    // rule as the automatic pipeline (A13 #6 / Phase 3).
    const question = await deps.repo.getQuestion(questionId);
    const cacheKey = verdictCacheKey({
      questionId,
      rubricVersion: question.rubricVersion,
      validatorVersion: deps.validatorVersion,
      normalized,
    });
    await deps.redis.set(cacheKey, JSON.stringify(verdict));
  }

  async function approve(
    questionId: string,
    normalized: string,
    target: { answerId: string } | { newCanonical: string },
  ): Promise<void> {
    const stillPending = await deps.redis.sismember(`q:${questionId}:pending`, normalized);
    if (!stillPending) return; // already resolved — double-click safe

    const approvedAnswers = await deps.repo.getAnswers(questionId);
    const targetAnswerId = 'answerId' in target ? target.answerId : null;
    const conflict = approvedAnswers.find((a) => a.id !== targetAnswerId && a.aliases.includes(normalized));
    if (conflict) {
      throw new Error(`"${normalized}" is already an alias of a different approved answer (${conflict.id}) for this question`);
    }

    let answerId: string;
    let canonical: string;
    if ('newCanonical' in target) {
      const created = await deps.repo.addAnswer({
        questionId,
        canonical: target.newCanonical,
        aliases: [normalized],
        source: 'admin',
        status: 'approved',
      });
      answerId = created.id;
      canonical = created.canonical;
    } else {
      const match = approvedAnswers.find((a) => a.id === target.answerId);
      if (!match) throw new Error(`"${target.answerId}" is not an approved answer for question ${questionId}`);
      answerId = match.id;
      canonical = match.canonical;
      if (!match.aliases.includes(normalized)) await deps.repo.addAlias(answerId, normalized);
    }

    await deps.redis.hset(`q:${questionId}:bank`, normalized, answerId);
    await deps.redis.hset(`q:${questionId}:answerMeta`, answerId, canonical);

    const verdict: Verdict = { status: 'valid', answerId, confidence: 1, source: 'admin', suggestedCanonical: null };
    await finalizeReview(questionId, normalized, verdict);
  }

  async function reject(questionId: string, normalized: string): Promise<void> {
    const stillPending = await deps.redis.sismember(`q:${questionId}:pending`, normalized);
    if (!stillPending) return; // already resolved — double-click safe

    const verdict: Verdict = { status: 'invalid', answerId: null, confidence: 1, source: 'admin', suggestedCanonical: null };
    await finalizeReview(questionId, normalized, verdict);
  }

  return { getPendingGroups, approve, reject };
}

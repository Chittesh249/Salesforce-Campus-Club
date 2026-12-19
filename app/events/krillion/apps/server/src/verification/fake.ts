/**
 * Phase 0 — fake IVerification, so M2 can plug something in today.
 *
 * What it does: marks an answer "valid" if it matches the answer bank
 * (exact or fuzzy), "invalid" otherwise. It never calls an AI, and never
 * produces "pending" — so it is NOT the real behaviour (A13 #4 requires AI
 * uncertainty and new-answer suggestions to always be pending for host
 * review). This fake exists only so the rest of the round flow can be
 * built and tested before the real verification pipeline (decide.ts,
 * llmClient.ts, queue.ts) is ready. It will be replaced by the real
 * createVerification({ redis, repo }).
 *
 * TEMPORARY: redis/repo types come from ./_contract until @krillion/shared
 * and the real db/repo.ts exist.
 */
import { IRepo, IVerification, matchBank, normalize, Verdict } from './_contract';

/** Minimal subset of an ioredis-like client this fake needs. Replace with
 * the real ioredis type once M1/M6 publish it. */
export interface RedisLike {
  hgetall(key: string): Promise<Record<string, string>>;
  hset(key: string, field: string, value: string): Promise<unknown>;
}

export function createFakeVerification(deps: { redis: RedisLike; repo: IRepo }): IVerification {
  const { redis, repo } = deps;
  const pendingListeners: ((questionId: string, count: number) => void)[] = [];

  return {
    async enqueue(job) {
      // A7: q:{q}:bank hash is aliasNormalized -> answerId.
      const bankHash = await redis.hgetall(`q:${job.questionId}:bank`);
      const bank = new Map(Object.entries(bankHash));
      const match = matchBank(job.normalized, bank);

      const verdict: Verdict = match
        ? {
            status: 'valid',
            answerId: match.answerId,
            confidence: 1,
            source: match.method === 'exact' ? 'bank' : 'fuzzy',
            suggestedCanonical: null,
          }
        : {
            status: 'invalid',
            answerId: null,
            confidence: 1,
            source: 'bank',
            suggestedCanonical: null,
          };

      await repo.saveVerdict({ submissionId: job.submissionId, verdict });
      // A7: q:{q}:verdicts hash is playerId -> JSON Verdict.
      await redis.hset(`q:${job.questionId}:verdicts`, job.playerId, JSON.stringify(verdict));
    },

    async drain() {
      // Nothing is queued — this fake verifies synchronously inside enqueue().
    },

    async pendingCount() {
      // This fake never produces "pending" verdicts.
      return 0;
    },

    async getPendingGroups() {
      return [];
    },

    async approve() {
      // Nothing to approve: this fake has no pending groups.
    },

    async reject() {
      // Nothing to reject: this fake has no pending groups.
    },

    onPendingChange(cb) {
      pendingListeners.push(cb);
    },
  };
}

// Re-exported so callers can build/normalize test data without reaching
// into _contract.ts directly.
export { normalize };

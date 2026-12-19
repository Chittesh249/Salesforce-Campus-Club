/**
 * Composes the whole per-job pipeline the team plan describes:
 *   1. bank lookup (decide.ts)
 *   2. cache lookup (decide.ts + the Redis verdict cache)
 *   3. AI call (llmClient.ts, through the concurrency/dedup gate)
 * and returns the final Verdict. This is the one piece of impure glue
 * queue.ts needs; everything it calls (decideFromBank/Cache/Ai) stays
 * pure and is tested on its own in decide.test.ts.
 *
 * Only completed (valid/invalid) verdicts are written to the cache —
 * never "pending" (A13 #6 / plan Phase 3).
 */
import { IRepo, Verdict, verdictCacheKey } from './_contract';
import { decideFromAi, decideFromBank, decideFromCache } from './decide';
import { LlmClient } from './llmClient';

export interface PipelineRedis {
  hgetall(key: string): Promise<Record<string, string>>;
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<unknown>;
}

export interface PipelineJobInput {
  questionId: string;
  raw: string;
  normalized: string;
}

export function createVerifyAnswer(deps: { repo: IRepo; redis: PipelineRedis; llm: LlmClient; validatorVersion: string }) {
  return async function verifyAnswer(job: PipelineJobInput): Promise<Verdict> {
    const bankHash = await deps.redis.hgetall(`q:${job.questionId}:bank`);
    const bank = new Map(Object.entries(bankHash));

    const bankVerdict = decideFromBank(job.normalized, bank);
    if (bankVerdict) return bankVerdict;

    const question = await deps.repo.getQuestion(job.questionId);
    const cacheKey = verdictCacheKey({
      questionId: job.questionId,
      rubricVersion: question.rubricVersion,
      validatorVersion: deps.validatorVersion,
      normalized: job.normalized,
    });

    const cachedRaw = await deps.redis.get(cacheKey);
    const cached: Verdict | null = cachedRaw ? (JSON.parse(cachedRaw) as Verdict) : null;
    const cacheVerdict = decideFromCache(cached);
    if (cacheVerdict) return cacheVerdict;

    const approvedAnswers = await deps.repo.getAnswers(job.questionId); // approved only (IRepo.getAnswers contract)
    const aiOutcome = await deps.llm.verify({
      question,
      approvedAnswers: approvedAnswers.map((a) => ({ id: a.id, canonical: a.canonical })),
      rawAnswer: job.raw,
    });
    const approvedIds = new Set(approvedAnswers.map((a) => a.id));
    const verdict = decideFromAi(aiOutcome, approvedIds);

    if (verdict.status !== 'pending') {
      await deps.redis.set(cacheKey, JSON.stringify(verdict));
    }
    return verdict;
  };
}

/**
 * Public entry point for the verification module (M3).
 *
 * `createFakeVerification` (Phase 0) is still exported for anyone who
 * wants the simple bank-only stand-in. `createVerification` is the real
 * thing: bank -> cache -> AI (decide.ts/llmClient.ts/concurrency.ts via
 * pipeline.ts), a durable queue with retries and a recovery sweep
 * (queue.ts, backed by pg-boss), and the host review methods
 * (review.ts) — composed here into one object matching IVerification
 * exactly (A6).
 *
 * `createVerification` reads its AI/queue configuration from env vars
 * (LLM_API_KEY, LLM_MODEL, LLM_TIMEOUT_MS, LLM_CONCURRENCY,
 * VALIDATOR_VERSION, DATABASE_URL) per A3/A12, so its call signature
 * stays exactly `createVerification({ redis, repo })` as A6 requires.
 *
 * One thing IVerification doesn't have a slot for: starting pg-boss is
 * asynchronous. The returned object has one extra field beyond the
 * interface, `ready: Promise<void>`, which M2's bootstrap should await
 * before accepting submissions when wiring the REAL implementation
 * (createFakeVerification and the test helpers below have nothing to
 * wait for, so this is a no-op for them).
 */
import { IRepo, IVerification, normalize, verdictCacheKey } from './_contract';
import { createLlmGate } from './concurrency';
import { createPgBossJobQueue } from './jobQueue.pgboss';
import { createOpenAiLlmClient } from './llmClient';
import { createVerifyAnswer } from './pipeline';
import { createVerificationQueue, VerificationJob } from './queue';
import { createReview } from './review';

export { createFakeVerification } from './fake';
export type { RedisLike } from './fake';

/** Everything this module needs from the real Redis client. */
export interface VerificationRedisClient {
  hgetall(key: string): Promise<Record<string, string>>;
  hset(key: string, field: string, value: string): Promise<unknown>;
  sadd(key: string, member: string): Promise<unknown>;
  srem(key: string, member: string): Promise<unknown>;
  scard(key: string): Promise<number>;
  smembers(key: string): Promise<string[]>;
  sismember(key: string, member: string): Promise<boolean>;
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<unknown>;
}

export function createVerification(deps: { redis: VerificationRedisClient; repo: IRepo }): IVerification & { ready: Promise<void> } {
  const apiKey = process.env.LLM_API_KEY ?? '';
  const model = process.env.LLM_MODEL ?? '';
  const timeoutMs = Number(process.env.LLM_TIMEOUT_MS ?? '4000');
  const concurrency = Number(process.env.LLM_CONCURRENCY ?? '8');
  const validatorVersion = process.env.VALIDATOR_VERSION ?? 'v1';
  const databaseUrl = process.env.DATABASE_URL ?? '';

  const baseLlm = createOpenAiLlmClient({ apiKey, model, timeoutMs });
  const llm = createLlmGate({
    client: baseLlm,
    concurrency,
    keyFor: (input) =>
      verdictCacheKey({
        questionId: input.question.id,
        rubricVersion: input.question.rubricVersion,
        validatorVersion,
        normalized: normalize(input.rawAnswer),
      }),
  });

  const verifyAnswer = createVerifyAnswer({ repo: deps.repo, redis: deps.redis, llm, validatorVersion });

  const jobQueue = createPgBossJobQueue<VerificationJob>({
    connectionString: databaseUrl,
    queueName: 'krillion-verification',
  });

  const queue = createVerificationQueue({ repo: deps.repo, redis: deps.redis, jobQueue, verifyAnswer });
  const review = createReview({ repo: deps.repo, redis: deps.redis, validatorVersion });

  const ready = jobQueue.start();

  return {
    enqueue: queue.enqueue,
    drain: queue.drain,
    pendingCount: queue.pendingCount,
    getPendingGroups: review.getPendingGroups,
    approve: review.approve,
    reject: review.reject,
    onPendingChange: queue.onPendingChange,
    ready,
  };
}

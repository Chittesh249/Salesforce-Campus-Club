/**
 * Wires the whole module together using only the fakes above — no
 * Postgres, no Redis, no API key. Used by the Phase 6 integration test
 * to exercise the full IVerification surface end to end.
 */
import { IRepo, IVerification } from '../_contract';
import { createLlmGate } from '../concurrency';
import { createFakeJobQueue } from '../jobQueue.fake';
import { LlmClient } from '../llmClient';
import { createVerifyAnswer } from '../pipeline';
import { createVerificationQueue, VerificationJob } from '../queue';
import { createReview } from '../review';
import { FakeRedis } from './fakeRedis';

export function createTestVerification(deps: {
  repo: IRepo;
  redis: FakeRedis;
  llm: LlmClient;
  validatorVersion?: string;
  llmConcurrency?: number;
}): IVerification {
  const validatorVersion = deps.validatorVersion ?? 'v1';
  const llm = createLlmGate({
    client: deps.llm,
    concurrency: deps.llmConcurrency ?? 8,
    keyFor: (input) => `${input.question.id}:${input.rawAnswer.toLowerCase()}`,
  });

  const verifyAnswer = createVerifyAnswer({ repo: deps.repo, redis: deps.redis, llm, validatorVersion });
  const jobQueue = createFakeJobQueue<VerificationJob>();
  const queue = createVerificationQueue({ repo: deps.repo, redis: deps.redis, jobQueue, verifyAnswer });
  const review = createReview({ repo: deps.repo, redis: deps.redis, validatorVersion });

  return {
    enqueue: queue.enqueue,
    drain: queue.drain,
    pendingCount: queue.pendingCount,
    getPendingGroups: review.getPendingGroups,
    approve: review.approve,
    reject: review.reject,
    onPendingChange: queue.onPendingChange,
  };
}

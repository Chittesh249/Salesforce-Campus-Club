/**
 * Public entry point for the verification module (M3).
 *
 * `createFakeVerification` is ready now (Phase 0) so M2 can plug it in
 * today. The real `createVerification` (decide.ts + llmClient.ts +
 * queue.ts, with the AI and the durable queue) comes in later phases and
 * will be exported from here too, with the same IVerification shape.
 */
export { createFakeVerification } from './fake';
export type { RedisLike } from './fake';

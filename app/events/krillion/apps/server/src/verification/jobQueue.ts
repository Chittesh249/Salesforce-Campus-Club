/**
 * A tiny durable-job-queue abstraction, so queue.ts doesn't need to know
 * whether it's talking to real pg-boss (Postgres) or a fake one in tests.
 *
 * `enqueue(jobId, data)` must be idempotent on jobId: calling it twice
 * with the same jobId does one unit of work, not two — that's how "job ID
 * comes from submissionId so retries never create duplicates" is enforced.
 *
 * `onJob` is the normal worker: called once per job, retried by the queue
 * itself (with backoff) on failure. `onDead` is called exactly once, after
 * retries are exhausted for a job, so the caller can still produce a
 * result (here: a "pending" verdict) instead of losing the job silently.
 */
export interface JobQueue<T> {
  enqueue(jobId: string, data: T): Promise<void>;
  onJob(handler: (data: T) => Promise<void>): void;
  onDead(handler: (data: T) => Promise<void>): void;
  start(): Promise<void>;
  stop(): Promise<void>;
}

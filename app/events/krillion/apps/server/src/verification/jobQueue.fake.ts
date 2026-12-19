/**
 * An in-memory JobQueue for tests. No Postgres needed.
 *
 * Simulates the same two behaviours the real pg-boss queue gives us:
 *  - enqueue(jobId, ...) is idempotent — a second enqueue with a jobId
 *    already seen does nothing.
 *  - a handler that throws is retried (with a short delay) up to
 *    `retryLimit` times; once exhausted, the job goes to the "dead"
 *    handler instead of being lost.
 */
import { JobQueue } from './jobQueue';

export function createFakeJobQueue<T>(opts?: { retryLimit?: number; retryDelayMs?: number }): JobQueue<T> & {
  /** Test helper: how many jobs are currently queued or running. */
  outstandingCount(): number;
} {
  const retryLimit = opts?.retryLimit ?? 3;
  const retryDelayMs = opts?.retryDelayMs ?? 1;

  const seen = new Set<string>();
  const queue: { jobId: string; data: T; attempt: number }[] = [];
  let jobHandler: ((data: T) => Promise<void>) | null = null;
  let deadHandler: ((data: T) => Promise<void>) | null = null;
  let outstanding = 0;
  let pumping = false;

  function delay(ms: number) {
    return new Promise<void>((resolve) => setTimeout(resolve, ms));
  }

  async function pump() {
    if (pumping) return;
    pumping = true;
    try {
      while (queue.length > 0) {
        const job = queue.shift();
        if (!job) continue;
        try {
          if (jobHandler) await jobHandler(job.data);
          outstanding--;
        } catch (err) {
          if (job.attempt + 1 >= retryLimit) {
            if (deadHandler) await deadHandler(job.data);
            outstanding--;
          } else {
            await delay(retryDelayMs);
            queue.push({ ...job, attempt: job.attempt + 1 });
          }
        }
      }
    } finally {
      pumping = false;
    }
  }

  return {
    onJob(handler) {
      jobHandler = handler;
    },
    onDead(handler) {
      deadHandler = handler;
    },
    async start() {},
    async stop() {},
    async enqueue(jobId, data) {
      if (seen.has(jobId)) return;
      seen.add(jobId);
      outstanding++;
      queue.push({ jobId, data, attempt: 0 });
      void pump();
    },
    outstandingCount() {
      return outstanding;
    },
  };
}

/**
 * The real, PostgreSQL-backed JobQueue, using pg-boss.
 *
 * NOT covered by automated tests here — there's no Postgres in this dev
 * setup — but it's written against pg-boss's real types, so it at least
 * typechecks against the actual API shape. Try it against a real
 * Postgres (e.g. via M6's docker-compose) before relying on it.
 *
 * How retries work: pg-boss retries a job on its own whenever the
 * handler throws, using retryLimit/retryDelay/retryBackoff. Once a job
 * exhausts its retries, pg-boss moves it to its `deadLetter` queue
 * (configured below) instead of calling our handler again — so we run a
 * second, separate worker on that dead-letter queue and treat it as
 * "permanently failed" (see queue.ts: this always becomes "pending" for
 * host review, never "invalid").
 */
import PgBoss from 'pg-boss';
import { JobQueue } from './jobQueue';

export function createPgBossJobQueue<T extends object>(opts: {
  connectionString: string;
  queueName: string;
  retryLimit?: number;
  retryDelaySeconds?: number;
}): JobQueue<T> {
  const boss = new PgBoss(opts.connectionString);
  const deadLetterQueue = `${opts.queueName}:dead`;
  const retryLimit = opts.retryLimit ?? 5;
  const retryDelay = opts.retryDelaySeconds ?? 2;

  let jobHandler: ((data: T) => Promise<void>) | null = null;
  let deadHandler: ((data: T) => Promise<void>) | null = null;

  return {
    onJob(handler) {
      jobHandler = handler;
    },
    onDead(handler) {
      deadHandler = handler;
    },

    async start() {
      await boss.start();
      await boss.createQueue(opts.queueName, {
        name: opts.queueName,
        retryLimit,
        retryBackoff: true,
        deadLetter: deadLetterQueue,
      });
      await boss.createQueue(deadLetterQueue, { name: deadLetterQueue });

      if (jobHandler) {
        const handler = jobHandler;
        await boss.work<T>(opts.queueName, { batchSize: 1 }, async (jobs) => {
          for (const job of jobs) await handler(job.data);
        });
      }
      if (deadHandler) {
        const handler = deadHandler;
        await boss.work<T>(deadLetterQueue, { batchSize: 1 }, async (jobs) => {
          for (const job of jobs) await handler(job.data);
        });
      }
    },

    async stop() {
      await boss.stop();
    },

    async enqueue(jobId, data) {
      // Explicit `id` is the idempotency key: pg-boss rejects a second
      // insert with the same id, so a retried enqueue() is a no-op.
      await boss.send(opts.queueName, data, {
        id: jobId,
        retryLimit,
        retryDelay,
        retryBackoff: true,
      });
    },
  };
}

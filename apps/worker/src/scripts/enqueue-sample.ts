import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { randomUUID } from 'node:crypto';
import { defaultJobOptions } from '../queue/queue-options';
import { SAMPLE_JOB_NAME, SAMPLE_QUEUE } from '../jobs/sample.handler';
import { loadEnv } from '../config/env';

const DEFAULT_DURATION_MS = 20_000;

async function main(): Promise<void> {
  const env = loadEnv(process.env);
  const durationMs = Number(process.env['SAMPLE_DURATION_MS'] ?? DEFAULT_DURATION_MS);
  const jobKey = `system.sample.${randomUUID()}`;

  const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
  const queue = new Queue(SAMPLE_QUEUE, {
    connection,
    prefix: env.QUEUE_PREFIX,
    defaultJobOptions: defaultJobOptions(SAMPLE_QUEUE),
  });
  await queue.add(SAMPLE_JOB_NAME, { jobKey, durationMs }, { jobId: jobKey });
  process.stdout.write(`enqueued ${jobKey} (${durationMs} ms)\n`);
  await queue.close();
  connection.disconnect();
}

main().catch((error: unknown) => {
  process.stderr.write(`${String(error)}\n`);
  process.exit(1);
});

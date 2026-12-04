import { createWorkerClient } from '@noticelens/db';
import { loadEnv } from '../config/env';
import { enqueueEnrichBacklog } from '../enrich/backlog';

async function main(): Promise<void> {
  const env = loadEnv(process.env);
  if (!env.DATABASE_URL_WORKER) throw new Error('DATABASE_URL_WORKER is required');
  const db = createWorkerClient(env.DATABASE_URL_WORKER);
  try {
    const queued = await enqueueEnrichBacklog(db);
    process.stdout.write(`queued ${queued} versions for enrichment\n`);
  } finally {
    await db.close();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${String(error)}\n`);
  process.exit(1);
});

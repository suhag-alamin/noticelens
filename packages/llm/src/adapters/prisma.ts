import type { Prisma, WorkerClient } from '@noticelens/db';
import type { CacheStore } from '../cache';
import type { CallLog } from '../call-log';

type CacheClient = Pick<WorkerClient, 'db' | 'withWorkspace'>;
type CallLogClient = Pick<WorkerClient, 'db' | 'withWorkspace'>;

export interface PrismaCacheStore extends CacheStore {
  purgeExpired(batchSize?: number): Promise<number>;
}

const DEFAULT_PURGE_BATCH = 1_000;

export function createPrismaCacheStore(client: CacheClient, actorId: string): PrismaCacheStore {
  const inScope = <T>(
    workspaceId: string | null,
    run: (delegate: CacheClient['db']['llmCache']) => Promise<T>,
  ): Promise<T> =>
    workspaceId === null
      ? run(client.db.llmCache)
      : client.withWorkspace({ workspaceId, userId: actorId }, (tx) => run(tx.llmCache));

  return {
    async get(key, workspaceId) {
      const row = await inScope(workspaceId, (cache) => cache.findUnique({ where: { key } }));
      if (!row || row.workspaceId !== workspaceId) {
        return null;
      }
      if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) {
        return null;
      }
      return row.response;
    },
    async set(key, task, value, ttlSeconds, workspaceId) {
      const expiresAt = ttlSeconds === null ? null : new Date(Date.now() + ttlSeconds * 1000);
      const response = value as Prisma.InputJsonValue;
      await inScope(workspaceId, (cache) =>
        cache.upsert({
          where: { key },
          create: { key, task, response, expiresAt, workspaceId },
          update: { task, response, expiresAt, workspaceId },
        }),
      );
    },
    async purgeExpired(batchSize = DEFAULT_PURGE_BATCH) {
      const rows = await client.db.$queryRaw<{ purged: number }[]>`select app.purge_llm_cache(${batchSize}::int) as purged`;
      return rows[0]?.purged ?? 0;
    },
  };
}

export function createPrismaCallLog(client: CallLogClient, actorId: string): CallLog {
  return {
    async record(entry) {
      const { workspaceId, ...fields } = entry;
      if (workspaceId === null) {
        await client.db.llmCall.create({ data: { workspaceId: null, ...fields } });
        return;
      }
      await client.withWorkspace({ workspaceId, userId: actorId }, (tx) =>
        tx.llmCall.create({ data: { workspaceId, ...fields } }),
      );
    },
  };
}

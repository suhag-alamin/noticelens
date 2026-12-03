import type { Prisma, WorkerClient } from '@noticelens/db';
import type { CacheStore } from '../cache';
import type { CallLog } from '../call-log';

type CacheClient = Pick<WorkerClient, 'db'>;
type CallLogClient = Pick<WorkerClient, 'db' | 'withWorkspace'>;

export function createPrismaCacheStore(client: CacheClient): CacheStore {
  return {
    async get(key) {
      const row = await client.db.llmCache.findUnique({ where: { key } });
      if (!row) {
        return null;
      }
      if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) {
        return null;
      }
      return row.response;
    },
    async set(key, task, value, ttlSeconds) {
      const expiresAt = ttlSeconds === null ? null : new Date(Date.now() + ttlSeconds * 1000);
      const response = value as Prisma.InputJsonValue;
      await client.db.llmCache.upsert({
        where: { key },
        create: { key, task, response, expiresAt },
        update: { task, response, expiresAt },
      });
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

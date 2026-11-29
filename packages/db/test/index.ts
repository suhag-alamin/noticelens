import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { inject } from 'vitest';
import { withDatabase } from './database-url';
import type { TestInfra } from './types';

export type { TestInfra } from './types';

export interface IsolatedDatabase {
  url: string;
  drop: () => Promise<void>;
}

export function getTestInfra(): TestInfra {
  return inject('testInfra');
}

export async function createIsolatedDatabase(
  infra: TestInfra = getTestInfra(),
): Promise<IsolatedDatabase> {
  const name = `t_${randomBytes(6).toString('hex')}`;
  const admin = new pg.Client({ connectionString: infra.databaseUrl });
  await admin.connect();
  try {
    await admin.query(`create database ${name} template ${infra.templateDatabase}`);
  } finally {
    await admin.end();
  }

  return {
    url: withDatabase(infra.databaseUrl, name),
    drop: async () => {
      const client = new pg.Client({ connectionString: infra.databaseUrl });
      await client.connect();
      try {
        await client.query(`drop database if exists ${name} with (force)`);
      } finally {
        await client.end();
      }
    },
  };
}

export function uniqueRedisPrefix(): string {
  return `t:${randomBytes(6).toString('hex')}`;
}

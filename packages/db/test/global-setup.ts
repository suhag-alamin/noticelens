import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { RedisContainer } from '@testcontainers/redis';
import pg from 'pg';
import type { TestProject } from 'vitest/node';
import { newTemplateName, withDatabase } from './database-url';
import './types';

const POSTGRES_IMAGE = 'pgvector/pgvector:0.8.7-pg18-trixie';
const REDIS_IMAGE = 'redis:8';
const SCHEMA_PATH = fileURLToPath(new URL('../../../db/schema.sql', import.meta.url));

async function createTemplate(adminUrl: string, template: string): Promise<void> {
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  await admin.query(`create database ${template}`);
  await admin.end();

  if (process.env['TEST_SKIP_SCHEMA'] === '1') return;

  const client = new pg.Client({ connectionString: withDatabase(adminUrl, template) });
  await client.connect();
  try {
    await client.query(await readFile(SCHEMA_PATH, 'utf8'));
  } finally {
    await client.end();
  }
}

async function dropDatabase(adminUrl: string, name: string): Promise<void> {
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  try {
    await admin.query(`drop database if exists ${name} with (force)`);
  } finally {
    await admin.end();
  }
}

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const presetDatabase = process.env['TEST_DATABASE_URL'];
  const presetRedis = process.env['TEST_REDIS_URL'];

  if (presetDatabase && presetRedis) {
    const templateDatabase = newTemplateName();
    await createTemplate(presetDatabase, templateDatabase);
    project.provide('testInfra', {
      databaseUrl: presetDatabase,
      redisUrl: presetRedis,
      templateDatabase,
    });
    return () => dropDatabase(presetDatabase, templateDatabase);
  }

  const [postgres, redis] = await Promise.all([
    new PostgreSqlContainer(POSTGRES_IMAGE).start(),
    new RedisContainer(REDIS_IMAGE).start(),
  ]);
  const databaseUrl = postgres.getConnectionUri();
  const templateDatabase = newTemplateName();
  await createTemplate(databaseUrl, templateDatabase);
  project.provide('testInfra', {
    databaseUrl,
    redisUrl: redis.getConnectionUrl(),
    templateDatabase,
  });

  return async () => {
    await Promise.all([postgres.stop(), redis.stop()]);
  };
}

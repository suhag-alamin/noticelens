import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { RedisContainer } from '@testcontainers/redis';
import pg from 'pg';
import type { TestProject } from 'vitest/node';
import { TEST_ROLE_PASSWORD, newTemplateName, withDatabase, withRole } from './database-url';
import './types';

const POSTGRES_IMAGE = 'pgvector/pgvector:0.8.7-pg18-trixie';
const REDIS_IMAGE = 'redis:8';
const ROLES_PATH = fileURLToPath(new URL('../../../infra/db/roles.sql', import.meta.url));
const PACKAGE_DIR = fileURLToPath(new URL('..', import.meta.url));
const run = promisify(execFile);

async function createTemplate(adminUrl: string, template: string): Promise<void> {
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  try {
    await admin.query(`create database ${template}`);
  } finally {
    await admin.end();
  }

  if (process.env['TEST_SKIP_SCHEMA'] === '1') return;

  const templateUrl = withDatabase(adminUrl, template);
  const client = new pg.Client({ connectionString: templateUrl });
  await client.connect();
  try {
    await client.query(
      `select set_config('init.app_migrator_password', $1, false),
              set_config('init.app_user_password', $1, false),
              set_config('init.app_worker_password', $1, false)`,
      [TEST_ROLE_PASSWORD],
    );
    await client.query(await readFile(ROLES_PATH, 'utf8'));
  } finally {
    await client.end();
  }

  await run('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    cwd: PACKAGE_DIR,
    env: { ...process.env, DATABASE_URL_MIGRATOR: withRole(templateUrl, 'app_migrator') },
  });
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
    try {
      await createTemplate(presetDatabase, templateDatabase);
    } catch (error) {
      await dropDatabase(presetDatabase, templateDatabase);
      throw error;
    }
    project.provide('testInfra', {
      databaseUrl: presetDatabase,
      redisUrl: presetRedis,
      templateDatabase,
    });
    return () => dropDatabase(presetDatabase, templateDatabase);
  }

  const started = await Promise.allSettled([
    new PostgreSqlContainer(POSTGRES_IMAGE).start(),
    new RedisContainer(REDIS_IMAGE).start(),
  ]);
  const [postgresResult, redisResult] = started;
  const stopAll = async (): Promise<void> => {
    await Promise.all(
      [postgresResult, redisResult].map((result) =>
        result?.status === 'fulfilled' ? result.value.stop() : Promise.resolve(),
      ),
    );
  };
  if (postgresResult?.status !== 'fulfilled' || redisResult?.status !== 'fulfilled') {
    await stopAll();
    const failure = [postgresResult, redisResult].find((result) => result?.status === 'rejected');
    throw failure?.status === 'rejected' ? failure.reason : new Error('test containers failed to start');
  }
  const postgres = postgresResult.value;
  const redis = redisResult.value;
  const databaseUrl = postgres.getConnectionUri();
  const templateDatabase = newTemplateName();
  try {
    await createTemplate(databaseUrl, templateDatabase);
  } catch (error) {
    await stopAll();
    throw error;
  }
  project.provide('testInfra', {
    databaseUrl,
    redisUrl: redis.getConnectionUrl(),
    templateDatabase,
  });

  return async () => {
    await Promise.all([postgres.stop(), redis.stop()]);
  };
}

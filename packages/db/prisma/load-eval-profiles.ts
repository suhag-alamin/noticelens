import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import { z } from 'zod';

const PROFILES_DIR = join(import.meta.dirname, '../../../eval/profiles');

const envSchema = z.object({ DATABASE_URL_MIGRATOR: z.url() });
const profileFileSchema = z.object({
  name: z.string().min(2),
  fields: z.record(z.string(), z.unknown()),
  preferences: z.record(z.string(), z.unknown()),
});

async function loadProfile(
  db: pg.Client,
  workspaceId: string,
  userId: string,
  file: z.infer<typeof profileFileSchema>,
): Promise<boolean> {
  const existing = await db.query('select 1 from company_profiles where workspace_id = $1 and name = $2', [
    workspaceId,
    file.name,
  ]);
  if (existing.rowCount) return false;
  const profileId = randomUUID();
  const versionId = randomUUID();
  await db.query('insert into company_profiles (id, workspace_id, name) values ($1, $2, $3)', [
    profileId,
    workspaceId,
    file.name,
  ]);
  await db.query(
    `insert into profile_versions (id, workspace_id, profile_id, version, fields, preferences, created_by)
     values ($1, $2, $3, 1, $4, $5, $6)`,
    [versionId, workspaceId, profileId, file.fields, file.preferences, userId],
  );
  await db.query('update company_profiles set current_version_id = $1 where id = $2', [versionId, profileId]);
  const jobKey = `profile.embed.${versionId}`;
  await db.query(
    `insert into outbox (queue, job_name, job_key, payload) values ('profile', 'profile.embed', $1, $2)
     on conflict do nothing`,
    [jobKey, { jobKey, workspaceId, userId, profileVersionId: versionId }],
  );
  return true;
}

async function main(): Promise<void> {
  const env = envSchema.parse(process.env);
  const db = new pg.Client({ connectionString: env.DATABASE_URL_MIGRATOR });
  await db.connect();
  try {
    const [workspaceId, userId] = [process.argv[2], process.argv[3]];
    if (!workspaceId || !userId) throw new Error('usage: db:load-eval-profiles <workspaceId> <ownerUserId>');
    const row = { workspace_id: workspaceId, user_id: userId };
    await db.query('begin');
    await db.query("select set_config('app.workspace_id', $1, true), set_config('app.user_id', $2, true)", [
      row.workspace_id,
      row.user_id,
    ]);
    for (const name of readdirSync(PROFILES_DIR).filter((entry) => entry.endsWith('.json'))) {
      const file = profileFileSchema.parse(JSON.parse(readFileSync(join(PROFILES_DIR, name), 'utf8')));
      const isLoaded = await loadProfile(db, row.workspace_id, row.user_id, file);
      process.stdout.write(`${file.name}: ${isLoaded ? 'loaded' : 'already present'}\n`);
    }
    await db.query('commit');
  } catch (error) {
    await db.query('rollback');
    throw error;
  } finally {
    await db.end();
  }
}

await main();

import type { APIRequestContext } from '@playwright/test';
import { generateSync } from 'otplib';
import pg from 'pg';
import { waitForLink } from './mailpit';

export const E2E_PASSWORD = 'e2e long passphrase for tests 2026';

export function uniqueEmail(label: string): string {
  return `e2e-${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
}

export function totpFor(secret: string): string {
  return generateSync({ secret });
}

export function secretFromUri(uri: string): string {
  return new URL(uri).searchParams.get('secret') ?? '';
}

async function csrfHeaders(
  request: APIRequestContext,
  origin: string,
): Promise<Record<string, string>> {
  const response = await request.get('/api/v1/csrf');
  const { csrfToken } = (await response.json()) as { csrfToken: string };
  return { 'x-csrf-token': csrfToken, origin };
}

export async function apiPost<T = unknown>(
  request: APIRequestContext,
  origin: string,
  path: string,
  data?: unknown,
): Promise<T> {
  const response = await request.post(path, {
    headers: await csrfHeaders(request, origin),
    ...(data === undefined ? {} : { data }),
  });
  if (!response.ok())
    throw new Error(`${path} failed with ${response.status()}: ${await response.text()}`);
  return (await response.json().catch(() => null)) as T;
}

export async function registerVerified(
  request: APIRequestContext,
  origin: string,
  email: string,
  name: string,
): Promise<void> {
  await apiPost(request, origin, '/api/auth/sign-up/email', {
    email,
    password: E2E_PASSWORD,
    name,
  });
  const link = await waitForLink(email, 'Verify your TenderLens email', '/api/auth/verify-email');
  const { pathname, search } = new URL(link);
  await request.get(`${pathname}${search}`, { headers: { origin }, maxRedirects: 0 });
}

export async function signIn(
  request: APIRequestContext,
  origin: string,
  email: string,
): Promise<void> {
  await apiPost(request, origin, '/api/auth/sign-in/email', { email, password: E2E_PASSWORD });
}

export async function enrollTwoFactor(request: APIRequestContext, origin: string): Promise<string> {
  const setup = await apiPost<{ totpURI: string }>(request, origin, '/api/auth/two-factor/enable', {
    password: E2E_PASSWORD,
  });
  const secret = secretFromUri(setup.totpURI);
  await apiPost(request, origin, '/api/auth/two-factor/verify-totp', { code: totpFor(secret) });
  return secret;
}

export async function promoteToPlatformAdmin(email: string): Promise<void> {
  const url = process.env['DATABASE_URL_MIGRATOR'];
  if (!url) throw new Error('DATABASE_URL_MIGRATOR is required to create the e2e admin');
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('update users set is_platform_admin = true where email = $1', [email]);
  } finally {
    await client.end();
  }
}

export async function setWorkspacePlan(
  ownerEmail: string,
  planCode: 'free' | 'pro' | 'team',
): Promise<void> {
  const url = process.env['DATABASE_URL_MIGRATOR'];
  if (!url) throw new Error('DATABASE_URL_MIGRATOR is required to change the e2e plan');
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('begin');
    const user = await client.query<{ id: string }>('select id from users where email = $1', [
      ownerEmail,
    ]);
    const userId = user.rows[0]?.id;
    if (!userId) throw new Error(`no user for ${ownerEmail}`);
    await client.query("select set_config('app.user_id', $1, true)", [userId]);
    const membership = await client.query<{ workspace_id: string }>(
      "select workspace_id from memberships where user_id = $1 and role = 'owner'",
      [userId],
    );
    const workspaceId = membership.rows[0]?.workspace_id;
    if (!workspaceId) throw new Error(`no owned workspace for ${ownerEmail}`);
    await client.query("select set_config('app.workspace_id', $1, true)", [workspaceId]);
    await client.query('update subscriptions set plan_code = $1 where workspace_id = $2', [
      planCode,
      workspaceId,
    ]);
    await client.query('commit');
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    await client.end();
  }
}

import { cookies, headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import type { SessionUser } from '@/lib/api/auth';
import { buildLoginUrl, safeReturnTo } from './return-to';
import {
  type SessionMembership,
  type SessionStatus,
  classifySessionResponse,
} from './session-status';

const API_URL = process.env['API_URL'] ?? 'http://localhost:4000';
const SESSION_TIMEOUT_MS = 5_000;

async function fetchSession(path: string): Promise<SessionStatus> {
  try {
    const response = await fetch(`${API_URL}${path}`, {
      headers: { cookie: (await cookies()).toString() },
      cache: 'no-store',
      signal: AbortSignal.timeout(SESSION_TIMEOUT_MS),
    });
    const body: unknown = await response.json().catch(() => null);
    return classifySessionResponse(response.status, body);
  } catch {
    return { status: 'error' };
  }
}

async function currentTarget(): Promise<string> {
  return safeReturnTo((await headers()).get('x-return-to'));
}

async function resolveUser(
  result: SessionStatus,
  options: { twoFactorSetupRedirect: boolean },
): Promise<SessionUser> {
  const target = await currentTarget();
  switch (result.status) {
    case 'ok':
      return result.user;
    case 'unauthenticated':
      return redirect(buildLoginUrl(target));
    case 'unverified':
      return redirect('/verify-email');
    case 'two-factor-required': {
      if (!options.twoFactorSetupRedirect)
        return redirect(`/2fa?returnTo=${encodeURIComponent(target)}`);
      const me = await fetchSession('/api/v1/me');
      if (me.status === 'ok' && !me.user.twoFactorEnabled) {
        return redirect('/app/settings/security?require2fa=1');
      }
      return redirect(`/2fa?returnTo=${encodeURIComponent(target)}`);
    }
    case 'forbidden':
      return notFound();
    case 'error':
      throw new Error('The session check failed. Try again in a moment.');
  }
}

export interface RequiredSession {
  user: SessionUser;
  memberships: SessionMembership[];
}

export async function requireSession(): Promise<RequiredSession> {
  const result = await fetchSession('/api/v1/me');
  const user = await resolveUser(result, { twoFactorSetupRedirect: false });
  return { user, memberships: result.status === 'ok' ? result.memberships : [] };
}

export async function requireUser(): Promise<SessionUser> {
  return (await requireSession()).user;
}

export async function fetchOptionalSession(): Promise<SessionStatus> {
  return fetchSession('/api/v1/me');
}

export async function requirePlatformAdmin(): Promise<SessionUser> {
  return resolveUser(await fetchSession('/api/v1/admin/me'), { twoFactorSetupRedirect: true });
}

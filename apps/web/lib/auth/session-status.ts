import type { SessionUser } from '@/lib/api/auth';

export type SessionStatus =
  | { status: 'ok'; user: SessionUser }
  | { status: 'unauthenticated' }
  | { status: 'unverified' }
  | { status: 'two-factor-required' }
  | { status: 'forbidden' }
  | { status: 'error' };

const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;

function errorCode(body: unknown): string | undefined {
  const code = (body as { error?: { code?: unknown } } | null)?.error?.code;
  return typeof code === 'string' ? code : undefined;
}

export function classifySessionResponse(status: number, body: unknown): SessionStatus {
  if (status === HTTP_OK) {
    const user = (body as { user?: SessionUser } | null)?.user;
    return user ? { status: 'ok', user } : { status: 'error' };
  }
  if (status === HTTP_UNAUTHORIZED) return { status: 'unauthenticated' };
  if (status !== HTTP_FORBIDDEN) return { status: 'error' };
  const code = errorCode(body);
  if (code === 'EMAIL_NOT_VERIFIED') return { status: 'unverified' };
  if (code === 'TWO_FACTOR_REQUIRED') return { status: 'two-factor-required' };
  return { status: 'forbidden' };
}

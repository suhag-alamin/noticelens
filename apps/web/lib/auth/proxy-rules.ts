import { buildLoginUrl } from './return-to';

export const SESSION_COOKIE_NAMES = ['tl.session_token', '__Secure-tl.session_token'] as const;

const PROTECTED_ROOTS = ['/app', '/admin'];

export type ProxyAction =
  { type: 'next'; returnTo?: string } | { type: 'redirect'; location: string };

export function hasSessionCookie(read: (name: string) => string | undefined): boolean {
  return SESSION_COOKIE_NAMES.some((name) => Boolean(read(name)));
}

function isProtected(pathname: string): boolean {
  return PROTECTED_ROOTS.some((root) => pathname === root || pathname.startsWith(`${root}/`));
}

export function decideProxyAction(input: {
  pathname: string;
  search: string;
  hasSession: boolean;
}): ProxyAction {
  if (!isProtected(input.pathname)) return { type: 'next' };
  const target = `${input.pathname}${input.search}`;
  if (!input.hasSession) return { type: 'redirect', location: buildLoginUrl(target) };
  return { type: 'next', returnTo: target };
}

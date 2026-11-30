import { NextResponse, type NextRequest } from 'next/server';
import { decideProxyAction, hasSessionCookie } from '@/lib/auth/proxy-rules';

const RETURN_TO_HEADER = 'x-return-to';

export function proxy(request: NextRequest) {
  const action = decideProxyAction({
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
    hasSession: hasSessionCookie((name) => request.cookies.get(name)?.value),
  });
  if (action.type === 'redirect') {
    return NextResponse.redirect(new URL(action.location, request.url));
  }
  const headers = new Headers(request.headers);
  headers.delete(RETURN_TO_HEADER);
  if (action.returnTo) headers.set(RETURN_TO_HEADER, action.returnTo);
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: ['/app/:path*', '/admin/:path*'] };

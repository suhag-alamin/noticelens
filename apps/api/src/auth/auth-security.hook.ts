import type { IncomingHttpHeaders } from 'node:http';
import type { FastifyInstance } from 'fastify';
import { errorBody } from './auth-http';
import { parseCookies } from './cookies';
import { CSRF_COOKIE, CSRF_HEADER, isCsrfExempt, verifyCsrf } from './csrf';
import type { IpRateLimiter } from './ip-rate-limiter';

const API_PREFIX = '/api/';
const AUTH_RATE_LIMIT = 20;
const AUTH_RATE_WINDOW_SECONDS = 60;
const AUTH_RATE_SCOPE = 'auth';
const RATE_LIMITED_PREFIXES = [
  '/api/auth/sign-in/',
  '/api/auth/sign-up/',
  '/api/auth/request-password-reset',
  '/api/auth/forget-password',
  '/api/auth/reset-password',
  '/api/auth/send-verification-email',
  '/api/auth/two-factor/verify',
];

export interface AuthSecurityDeps {
  appOrigin: string;
  rateLimiter: IpRateLimiter;
  csrfSecret: string;
  onError: (err: unknown) => void;
}

function headerValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function isSameSite(headers: IncomingHttpHeaders, appOrigin: string): boolean {
  const origin = headerValue(headers.origin);
  if (origin && origin !== appOrigin) return false;
  const fetchSite = headerValue(headers['sec-fetch-site']);
  return !fetchSite || fetchSite === 'same-origin' || fetchSite === 'none';
}

function isRateLimited(path: string): boolean {
  return RATE_LIMITED_PREFIXES.some((prefix) => path.startsWith(prefix));
}

export function registerAuthSecurity(fastify: FastifyInstance, deps: AuthSecurityDeps): void {
  fastify.addHook('onRequest', async (request, reply) => {
    const path = request.url.split('?')[0] ?? '';
    if (!path.startsWith(API_PREFIX)) return;

    if (!isCsrfExempt(request.method, request.url)) {
      if (!isSameSite(request.headers, deps.appOrigin)) {
        return reply
          .code(403)
          .send(errorBody('FORBIDDEN', 'Cross-site requests are not allowed.', request.id));
      }
      const header = request.headers[CSRF_HEADER];
      const valid = verifyCsrf({
        cookie: parseCookies(request.headers.cookie)[CSRF_COOKIE],
        header: Array.isArray(header) ? header[0] : header,
        secret: deps.csrfSecret,
      });
      if (!valid) {
        return reply
          .code(403)
          .send(errorBody('FORBIDDEN', 'Invalid or missing CSRF token.', request.id));
      }
    }

    if (!isRateLimited(path)) return;
    try {
      const result = await deps.rateLimiter.consume(
        request.ip,
        AUTH_RATE_SCOPE,
        AUTH_RATE_LIMIT,
        AUTH_RATE_WINDOW_SECONDS,
      );
      if (!result.allowed) {
        return reply
          .code(429)
          .header('Retry-After', String(result.retryAfterSeconds))
          .send(errorBody('RATE_LIMITED', 'Too many requests. Try again later.', request.id));
      }
    } catch (err) {
      deps.onError(err);
      return reply
        .code(503)
        .send(errorBody('INTERNAL', 'Service temporarily unavailable.', request.id));
    }
  });
}

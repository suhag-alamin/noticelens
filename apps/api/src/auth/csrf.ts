import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const CSRF_COOKIE = 'tl_csrf';
export const CSRF_HEADER = 'x-csrf-token';

const NONCE_BYTES = 32;
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const WEBHOOK_PREFIX = '/api/v1/webhooks/';

function sign(nonce: string, secret: string): string {
  return createHmac('sha256', secret).update(`csrf:${nonce}`).digest('base64url');
}

function sameValue(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function issueCsrfToken(secret: string): string {
  const nonce = randomBytes(NONCE_BYTES).toString('base64url');
  return `${nonce}.${sign(nonce, secret)}`;
}

export function verifyCsrf(input: {
  cookie: string | undefined;
  header: string | undefined;
  secret: string;
}): boolean {
  const { cookie, header, secret } = input;
  if (!cookie || !header || !sameValue(cookie, header)) return false;
  const [nonce, signature, ...rest] = cookie.split('.');
  if (!nonce || !signature || rest.length > 0) return false;
  return sameValue(signature, sign(nonce, secret));
}

export function isCsrfExempt(method: string, url: string): boolean {
  if (SAFE_METHODS.has(method.toUpperCase())) return true;
  const path = url.split('?')[0] ?? '';
  return path.startsWith(WEBHOOK_PREFIX);
}

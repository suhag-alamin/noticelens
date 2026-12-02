export const DEFAULT_RETURN_TO = '/app';

const ALLOWED_ROOTS = ['/app', '/admin', '/invite'];
const MAX_CONTROL_CODE = 0x1f;
const DELETE_CODE = 0x7f;

function hasControlCharacter(value: string): boolean {
  return Array.from(value).some((char) => {
    const code = char.charCodeAt(0);
    return code <= MAX_CONTROL_CODE || code === DELETE_CODE;
  });
}

function hasAllowedRoot(path: string): boolean {
  return ALLOWED_ROOTS.some((root) => path === root || path.startsWith(`${root}/`));
}

function decodes(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

export function isSafeReturnTo(value: unknown): value is string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return false;
  if (value.includes('\\') || hasControlCharacter(value)) return false;
  const decoded = decodes(value);
  if (decoded === null || hasControlCharacter(decoded) || decoded.includes('\\')) return false;
  const path = value.split(/[?#]/)[0] ?? '';
  const decodedPath = decodes(path) ?? '';
  if (decodedPath.split('/').includes('..')) return false;
  return hasAllowedRoot(path);
}

export function safeReturnTo(value: unknown): string {
  return isSafeReturnTo(value) ? value : DEFAULT_RETURN_TO;
}

export function buildLoginUrl(target: string): string {
  return isSafeReturnTo(target) ? `/login?returnTo=${encodeURIComponent(target)}` : '/login';
}

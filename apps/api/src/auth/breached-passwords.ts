import { BREACHED_PASSWORDS } from './breached-passwords.data';

const breached: ReadonlySet<string> = new Set(BREACHED_PASSWORDS);

export function isBreachedPassword(password: string): boolean {
  return breached.has(password.toLowerCase());
}

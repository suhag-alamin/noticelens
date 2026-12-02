import type { SessionMembership } from '@/lib/auth/session-status';

export const WORKSPACE_COOKIE = 'tl_ws';

export function pickCurrentMembership(
  memberships: readonly SessionMembership[],
  cookieValue: string | undefined,
): SessionMembership | null {
  return memberships.find((entry) => entry.workspaceId === cookieValue) ?? memberships[0] ?? null;
}

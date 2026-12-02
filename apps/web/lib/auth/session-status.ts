import { memberRoleSchema, type MemberRole } from '@noticelens/shared';
import type { SessionUser } from '@/lib/api/auth';

export interface SessionMembership {
  workspaceId: string;
  role: MemberRole;
  workspace: { name: string; slug: string };
}

export type SessionStatus =
  | { status: 'ok'; user: SessionUser; memberships: SessionMembership[] }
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

function parseMemberships(value: unknown): SessionMembership[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry: unknown): SessionMembership[] => {
    const item = entry as Partial<SessionMembership> | null;
    const role = memberRoleSchema.safeParse(item?.role);
    const { name, slug } = item?.workspace ?? {};
    if (typeof item?.workspaceId !== 'string' || !role.success) return [];
    if (typeof name !== 'string' || typeof slug !== 'string') return [];
    return [{ workspaceId: item.workspaceId, role: role.data, workspace: { name, slug } }];
  });
}

export function classifySessionResponse(status: number, body: unknown): SessionStatus {
  if (status === HTTP_OK) {
    const parsed = body as { user?: SessionUser; memberships?: unknown } | null;
    if (!parsed?.user) return { status: 'error' };
    return { status: 'ok', user: parsed.user, memberships: parseMemberships(parsed.memberships) };
  }
  if (status === HTTP_UNAUTHORIZED) return { status: 'unauthenticated' };
  if (status !== HTTP_FORBIDDEN) return { status: 'error' };
  const code = errorCode(body);
  if (code === 'EMAIL_NOT_VERIFIED') return { status: 'unverified' };
  if (code === 'TWO_FACTOR_REQUIRED') return { status: 'two-factor-required' };
  return { status: 'forbidden' };
}

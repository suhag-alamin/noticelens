import { SetMetadata } from '@nestjs/common';
import type { MemberRole } from '@tenderlens/shared';

export const ROLES_KEY = 'workspace:minRole';

const ROLE_RANK: Record<MemberRole, number> = {
  viewer: 0,
  member: 1,
  admin: 2,
  owner: 3,
};

export const DEFAULT_MIN_ROLE: MemberRole = 'viewer';

export function hasMinRole(actual: MemberRole, minimum: MemberRole): boolean {
  return ROLE_RANK[actual] >= ROLE_RANK[minimum];
}

export const Roles = (minimum: MemberRole) => SetMetadata(ROLES_KEY, minimum);

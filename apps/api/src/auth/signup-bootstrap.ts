import { randomBytes } from 'node:crypto';
import type { TenantClient } from '@tenderlens/db';
import { uuidv7 } from '../common/uuid';

const MAX_ATTEMPTS = 4;
const SLUG_BASE_LENGTH = 40;
const SLUG_SUFFIX_BYTES = 4;
const WORKSPACE_NAME_LENGTH = 80;
const FREE_PLAN = 'free';

export interface NewAccount {
  id: string;
  email: string;
  name: string;
}

function slugify(value: string): string {
  const slug = value
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_BASE_LENGTH)
    .replace(/-+$/g, '');
  return slug || 'workspace';
}

export function personalWorkspaceSlug(name: string): string {
  return `${slugify(name)}-${randomBytes(SLUG_SUFFIX_BYTES).toString('hex')}`;
}

function personalWorkspaceName(name: string): string {
  const base = name.trim() || 'My';
  return `${base}'s workspace`.slice(0, WORKSPACE_NAME_LENGTH);
}

function violatedConstraint(error: unknown): string {
  if (typeof error !== 'object' || error === null) return '';
  const record = error as { code?: unknown; meta?: unknown; message?: unknown };
  if (record.code !== 'P2002') return '';
  return `${JSON.stringify(record.meta ?? {})} ${String(record.message ?? '')}`;
}

export async function bootstrapAccount(tenant: TenantClient, account: NewAccount): Promise<void> {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const workspaceId = uuidv7();
    try {
      await tenant.withWorkspace({ workspaceId, userId: account.id }, async (tx) => {
        await tx.$executeRaw`insert into users (id, email, name) values (${account.id}, ${account.email}, ${account.name})`;
        await tx.workspace.create({
          data: {
            id: workspaceId,
            name: personalWorkspaceName(account.name),
            slug: personalWorkspaceSlug(account.name),
          },
          select: { id: true },
        });
        await tx.membership.create({
          data: { workspaceId, userId: account.id, role: 'owner' },
          select: { userId: true },
        });
        await tx.subscription.create({
          data: { workspaceId, planCode: FREE_PLAN },
          select: { workspaceId: true },
        });
      });
      return;
    } catch (error) {
      const detail = violatedConstraint(error);
      if (detail.includes('slug') && attempt < MAX_ATTEMPTS) continue;
      if (detail && !detail.includes('slug')) return;
      throw error;
    }
  }
}

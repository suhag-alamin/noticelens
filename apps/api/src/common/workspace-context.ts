import { AsyncLocalStorage } from 'node:async_hooks';
import type { MemberRole } from '@noticelens/shared';
import { ApiError } from '../errors/api-error';

export interface WorkspaceContext {
  workspaceId: string;
  userId: string;
  role: MemberRole;
  ip: string | null;
  userAgent: string | null;
}

const storage = new AsyncLocalStorage<WorkspaceContext>();

export function runWithWorkspace<T>(context: WorkspaceContext, fn: () => T): T {
  return storage.run(context, fn);
}

export function currentWorkspaceContext(): WorkspaceContext | undefined {
  return storage.getStore();
}

export function requireWorkspaceContext(): WorkspaceContext {
  const context = storage.getStore();
  if (!context) throw new ApiError('INTERNAL', 'Workspace context is not available.');
  return context;
}

import type { ApiErrorCode } from '../errors';

export type PlanCode = 'free' | 'pro' | 'team';
export type WorkspaceRole = 'owner' | 'admin' | 'member' | 'viewer';

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface ApiErrorBody {
  error: {
    code: ApiErrorCode;
    message: string;
    requestId: string;
    details?: Record<string, unknown>;
  };
}

export interface UserSummary {
  id: string;
  name: string;
  email: string;
  initials: string;
}

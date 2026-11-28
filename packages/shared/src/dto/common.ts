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

export type ApiErrorCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'VALIDATION_FAILED'
  | 'CONFLICT_STALE'
  | 'PLAN_LIMIT_REACHED'
  | 'RATE_LIMITED'
  | 'LLM_UNAVAILABLE'
  | 'UPLOAD_INVALID'
  | 'INVITE_INVALID'
  | 'EMAIL_NOT_VERIFIED'
  | 'TWO_FACTOR_REQUIRED'
  | 'INTERNAL';

export interface UserSummary {
  id: string;
  name: string;
  email: string;
  initials: string;
}

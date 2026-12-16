import { ApiClientError } from './api/client';
import type { ChatFailure } from './chat-state';

export function toChatFailure(error: unknown): ChatFailure {
  if (error instanceof ApiClientError) {
    if (error.code === 'PLAN_LIMIT_REACHED') {
      return { kind: 'plan_limit', message: 'You used all of today\'s questions included in your plan.' };
    }
    if (error.code === 'RATE_LIMITED') {
      return {
        kind: 'rate_limited',
        message: 'You are asking too fast.',
        ...(error.retryAfterSeconds === undefined ? {} : { retryAfterSeconds: error.retryAfterSeconds }),
      };
    }
    if (error.code === 'LLM_UNAVAILABLE') {
      return { kind: 'unavailable', message: 'The assistant is unavailable right now. The summary and checklist still work.' };
    }
  }
  return { kind: 'other', message: 'Something went wrong. Try again.' };
}

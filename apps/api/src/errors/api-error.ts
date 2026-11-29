import { type ApiErrorCode, ERROR_HTTP_STATUS } from '@tenderlens/shared';

export class ApiError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  get status(): number {
    return ERROR_HTTP_STATUS[this.code];
  }
}

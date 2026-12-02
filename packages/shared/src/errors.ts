import { z } from 'zod';

export const API_ERROR_CODES = [
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'VALIDATION_FAILED',
  'CONFLICT_STALE',
  'PLAN_LIMIT_REACHED',
  'RATE_LIMITED',
  'LLM_UNAVAILABLE',
  'UPLOAD_INVALID',
  'INVITE_INVALID',
  'INVALID_SIGNATURE',
  'EMAIL_NOT_VERIFIED',
  'TWO_FACTOR_REQUIRED',
  'INTERNAL',
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export const ERROR_HTTP_STATUS: Readonly<Record<ApiErrorCode, number>> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VALIDATION_FAILED: 422,
  CONFLICT_STALE: 409,
  PLAN_LIMIT_REACHED: 402,
  RATE_LIMITED: 429,
  LLM_UNAVAILABLE: 503,
  UPLOAD_INVALID: 422,
  INVITE_INVALID: 400,
  INVALID_SIGNATURE: 400,
  EMAIL_NOT_VERIFIED: 403,
  TWO_FACTOR_REQUIRED: 403,
  INTERNAL: 500,
};

export const apiErrorCodeSchema = z.enum(API_ERROR_CODES);

export const apiErrorBodySchema = z.object({
  error: z.object({
    code: apiErrorCodeSchema,
    message: z.string(),
    requestId: z.string(),
    details: z.record(z.string(), z.unknown()).optional(),
  }),
});

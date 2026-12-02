import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Inject,
} from '@nestjs/common';
import type { ApiErrorBody, ApiErrorCode } from '@noticelens/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Logger } from 'pino';
import { ZodError } from 'zod';
import { LOGGER } from '../tokens';
import { ApiError } from './api-error';

interface Translated {
  status: number;
  code: ApiErrorCode;
  message: string;
  details?: Record<string, unknown>;
  retryAfterSeconds?: number;
}

const INTERNAL_MESSAGE = 'Internal server error';

function codeForClientStatus(status: number): ApiErrorCode {
  switch (status) {
    case 401:
      return 'UNAUTHENTICATED';
    case 403:
      return 'FORBIDDEN';
    case 404:
      return 'NOT_FOUND';
    case 409:
      return 'CONFLICT_STALE';
    case 429:
      return 'RATE_LIMITED';
    default:
      return 'VALIDATION_FAILED';
  }
}

function statusOf(exception: unknown): number | undefined {
  if (exception instanceof HttpException) return exception.getStatus();
  if (typeof exception === 'object' && exception !== null && 'statusCode' in exception) {
    const status = (exception as { statusCode: unknown }).statusCode;
    return typeof status === 'number' ? status : undefined;
  }
  return undefined;
}

function isSafeClientError(exception: unknown): exception is Error {
  if (exception instanceof HttpException) return true;
  const code = (exception as { code?: unknown } | null)?.code;
  return exception instanceof Error && typeof code === 'string' && code.startsWith('FST_ERR_');
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(@Inject(LOGGER) private readonly logger: Logger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const reply = http.getResponse<FastifyReply>();
    const request = http.getRequest<FastifyRequest>();
    const translated = this.translate(exception, request.id);

    const body: ApiErrorBody = {
      error: {
        code: translated.code,
        message: translated.message,
        requestId: request.id,
        ...(translated.details ? { details: translated.details } : {}),
      },
    };

    reply.status(translated.status);
    if (translated.retryAfterSeconds !== undefined) {
      reply.header('Retry-After', String(translated.retryAfterSeconds));
    }
    reply.send(body);
  }

  private translate(exception: unknown, requestId: string): Translated {
    if (exception instanceof ApiError) {
      if (exception.status >= 500) {
        this.logger.error({ err: exception, requestId }, 'api error');
      }
      const retry = exception.details?.['retryAfterSeconds'];
      return {
        status: exception.status,
        code: exception.code,
        message: exception.message,
        ...(exception.details ? { details: exception.details } : {}),
        ...(typeof retry === 'number' ? { retryAfterSeconds: retry } : {}),
      };
    }

    if (exception instanceof ZodError) {
      return {
        status: 422,
        code: 'VALIDATION_FAILED',
        message: 'Request validation failed',
        details: {
          issues: exception.issues.map(({ path, message, code }) => ({ path, message, code })),
        },
      };
    }

    const status = statusOf(exception);
    if (status !== undefined && status >= 400 && status < 500) {
      return {
        status,
        code: codeForClientStatus(status),
        message: isSafeClientError(exception) ? exception.message : 'Request failed',
      };
    }

    this.logger.error({ err: exception, requestId }, 'unhandled exception');
    return { status: 500, code: 'INTERNAL', message: INTERNAL_MESSAGE };
  }
}

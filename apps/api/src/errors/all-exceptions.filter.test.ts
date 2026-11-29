import { type ArgumentsHost, BadRequestException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { type ZodError, z } from 'zod';
import { AllExceptionsFilter } from './all-exceptions.filter';
import { ApiError } from './api-error';

function run(exception: unknown) {
  const send = vi.fn();
  const header = vi.fn();
  const reply = { status: vi.fn().mockReturnThis(), header, send };
  const request = { id: 'req-1' };
  const host = {
    switchToHttp: () => ({ getResponse: () => reply, getRequest: () => request }),
  } as unknown as ArgumentsHost;
  const logger = { error: vi.fn(), warn: vi.fn() };
  new AllExceptionsFilter(logger as never).catch(exception, host);
  return { reply, header, body: send.mock.calls[0]?.[0], logger };
}

describe('AllExceptionsFilter', () => {
  it('formats ApiError with its code and status', () => {
    const { reply, body } = run(new ApiError('PLAN_LIMIT_REACHED', 'limit hit'));
    expect(reply.status).toHaveBeenCalledWith(402);
    expect(body).toEqual({
      error: { code: 'PLAN_LIMIT_REACHED', message: 'limit hit', requestId: 'req-1' },
    });
  });

  it('adds Retry-After for rate limited errors that carry it', () => {
    const { header } = run(new ApiError('RATE_LIMITED', 'slow down', { retryAfterSeconds: 7 }));
    expect(header).toHaveBeenCalledWith('Retry-After', '7');
  });

  it('maps zod errors to VALIDATION_FAILED with issues', () => {
    const result = z.object({ name: z.string() }).safeParse({});
    const { reply, body } = run(result.error as ZodError);
    expect(reply.status).toHaveBeenCalledWith(422);
    expect(body.error.code).toBe('VALIDATION_FAILED');
    expect(body.error.details.issues[0]).toMatchObject({ path: ['name'] });
  });

  it('maps nest http exceptions by status', () => {
    expect(run(new NotFoundException()).body.error.code).toBe('NOT_FOUND');
    expect(run(new BadRequestException('bad')).body.error.code).toBe('VALIDATION_FAILED');
  });

  it('maps framework errors that expose a statusCode', () => {
    const { reply, body } = run(
      Object.assign(new Error('Body is not valid JSON'), { statusCode: 400 }),
    );
    expect(reply.status).toHaveBeenCalledWith(400);
    expect(body.error.code).toBe('VALIDATION_FAILED');
  });

  it('does not pass through messages of non framework errors with a statusCode', () => {
    const { body } = run(
      Object.assign(new Error('provider said key sk-123 invalid'), { statusCode: 401 }),
    );
    expect(body.error.message).toBe('Request failed');
  });

  it('hides internals of unexpected errors and logs them', () => {
    const { reply, body, logger } = run(new Error('db password is hunter2'));
    expect(reply.status).toHaveBeenCalledWith(500);
    expect(body.error).toEqual({
      code: 'INTERNAL',
      message: 'Internal server error',
      requestId: 'req-1',
    });
    expect(JSON.stringify(body)).not.toContain('hunter2');
    expect(logger.error).toHaveBeenCalled();
  });

  it('does not leak non-error throwables', () => {
    expect(run('boom').body.error.code).toBe('INTERNAL');
  });
});

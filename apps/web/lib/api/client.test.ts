import { describe, expect, it, vi } from 'vitest';
import { ApiClientError, createApiClient } from './client';

interface Call {
  url: string;
  init: RequestInit;
}

function fakeFetch(
  responses: Array<{ status?: number; body?: unknown; headers?: Record<string, string> }>,
) {
  const calls: Call[] = [];
  const queue = [...responses];
  const impl = vi.fn(async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    const next = queue.shift() ?? { status: 200, body: {} };
    return new Response(next.body === undefined ? null : JSON.stringify(next.body), {
      status: next.status ?? 200,
      headers: { 'content-type': 'application/json', ...next.headers },
    });
  });
  return { impl: impl as unknown as typeof fetch, calls };
}

function clientWith(responses: Parameters<typeof fakeFetch>[0], cookie?: string) {
  const { impl, calls } = fakeFetch(responses);
  const client = createApiClient({ fetchImpl: impl, readCookie: () => cookie });
  return { client, calls };
}

describe('api client', () => {
  it('sends GET requests without a csrf header or body', async () => {
    const { client, calls } = clientWith([{ body: { ok: true } }]);

    await client.get('/api/v1/me');

    expect(calls[0]?.url).toBe('/api/v1/me');
    expect(calls[0]?.init.method).toBe('GET');
    expect(new Headers(calls[0]?.init.headers).has('x-csrf-token')).toBe(false);
    expect(calls[0]?.init.body).toBeUndefined();
  });

  it('adds the csrf cookie value as a header on writes and sends json', async () => {
    const { client, calls } = clientWith([{ body: {} }], 'nonce.sig');

    await client.post('/api/auth/sign-in/email', { email: 'a@b.co' });

    const headers = new Headers(calls[0]?.init.headers);
    expect(headers.get('x-csrf-token')).toBe('nonce.sig');
    expect(headers.get('content-type')).toBe('application/json');
    expect(calls[0]?.init.body).toBe(JSON.stringify({ email: 'a@b.co' }));
  });

  it('fetches a csrf token first when the cookie is missing', async () => {
    const { client, calls } = clientWith([{ body: { csrfToken: 'fresh.token' } }, { body: {} }]);

    await client.post('/api/auth/sign-out');

    expect(calls[0]?.url).toBe('/api/v1/csrf');
    expect(new Headers(calls[1]?.init.headers).get('x-csrf-token')).toBe('fresh.token');
  });

  it('does not set a json content type when there is no body', async () => {
    const { client, calls } = clientWith([{ body: {} }], 'a.b');

    await client.post('/api/auth/revoke-sessions');

    expect(new Headers(calls[0]?.init.headers).has('content-type')).toBe(false);
  });

  it('retries once with a new token when the server rejects the csrf token', async () => {
    const { client, calls } = clientWith(
      [
        {
          status: 403,
          body: {
            error: {
              code: 'FORBIDDEN',
              message: 'Invalid or missing CSRF token.',
              requestId: 'r1',
            },
          },
        },
        { body: { csrfToken: 'renewed.token' } },
        { body: { done: true } },
      ],
      'stale.token',
    );

    const result = await client.post('/api/auth/sign-out');

    expect(result).toEqual({ done: true });
    expect(calls).toHaveLength(3);
    expect(new Headers(calls[2]?.init.headers).get('x-csrf-token')).toBe('renewed.token');
  });

  it('parses the api error envelope', async () => {
    const { client } = clientWith([
      {
        status: 403,
        body: {
          error: { code: 'EMAIL_NOT_VERIFIED', message: 'Verify first.', requestId: 'req_1' },
        },
      },
    ]);

    const error = await client.get('/api/v1/me').catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiClientError);
    expect(error).toMatchObject({
      status: 403,
      code: 'EMAIL_NOT_VERIFIED',
      message: 'Verify first.',
      requestId: 'req_1',
    });
  });

  it('parses a better auth error body', async () => {
    const { client } = clientWith(
      [
        {
          status: 401,
          body: { code: 'INVALID_EMAIL_OR_PASSWORD', message: 'Invalid email or password' },
        },
      ],
      'a.b',
    );

    const error = await client.post('/api/auth/sign-in/email', {}).catch((e: unknown) => e);

    expect(error).toMatchObject({
      status: 401,
      code: 'INVALID_EMAIL_OR_PASSWORD',
      message: 'Invalid email or password',
    });
  });

  it('exposes retry-after on rate limited responses', async () => {
    const { client } = clientWith(
      [
        {
          status: 429,
          headers: { 'retry-after': '42' },
          body: { error: { code: 'RATE_LIMITED', message: 'Slow down', requestId: 'r' } },
        },
      ],
      'a.b',
    );

    const error = (await client
      .post('/api/auth/sign-in/email', {})
      .catch((e: unknown) => e)) as ApiClientError;

    expect(error.retryAfterSeconds).toBe(42);
  });

  it('falls back to a generic error for non json failures', async () => {
    const impl = vi.fn(
      async () => new Response('Bad gateway', { status: 502 }),
    ) as unknown as typeof fetch;
    const client = createApiClient({ fetchImpl: impl, readCookie: () => undefined });

    const error = (await client.get('/api/v1/me').catch((e: unknown) => e)) as ApiClientError;

    expect(error).toBeInstanceOf(ApiClientError);
    expect(error.status).toBe(502);
    expect(error.code).toBe('UNKNOWN');
  });

  it('returns null for empty successful responses', async () => {
    const impl = vi.fn(async () => new Response(null, { status: 204 })) as unknown as typeof fetch;
    const client = createApiClient({ fetchImpl: impl, readCookie: () => 'a.b' });

    expect(await client.post('/api/auth/sign-out')).toBeNull();
  });
  it.each([
    ['patch', 'PATCH'],
    ['delete', 'DELETE'],
  ] as const)('sends %s with a csrf header', async (method, verb) => {
    const { client, calls } = clientWith([{ status: 204 }], 'token-1');

    const result = await client[method]('/api/v1/w/1');

    expect(result).toBeNull();
    expect(calls[0]?.init.method).toBe(verb);
    expect(new Headers(calls[0]?.init.headers).get('x-csrf-token')).toBe('token-1');
  });
  it('sends multipart bodies without forcing a json content type', async () => {
    const { client, calls } = clientWith([{ body: { id: 'f1' } }], 'nonce.sig');
    const form = new FormData();
    form.set('file', new Blob(['%PDF-1.4'], { type: 'application/pdf' }), 'a.pdf');

    await client.postForm('/api/v1/w/w1/files', form);

    const headers = new Headers(calls[0]?.init.headers);
    expect(calls[0]?.init.body).toBe(form);
    expect(headers.get('x-csrf-token')).toBe('nonce.sig');
    expect(headers.has('content-type')).toBe(false);
  });

  it('retries a multipart upload once after a csrf rejection', async () => {
    const { client, calls } = clientWith(
      [
        { status: 403, body: { error: { code: 'FORBIDDEN', message: 'csrf' } } },
        { body: { csrfToken: 'fresh.token' } },
        { body: { id: 'f1' } },
      ],
      'stale',
    );

    const result = await client.postForm('/api/v1/w/w1/files', new FormData());

    expect(result).toEqual({ id: 'f1' });
    expect(calls).toHaveLength(3);
  });

  it('surfaces api errors from a multipart upload', async () => {
    const { client } = clientWith(
      [{ status: 422, body: { error: { code: 'UPLOAD_INVALID', message: 'Upload a PDF or DOCX file.' } } }],
      'nonce.sig',
    );

    await expect(client.postForm('/api/v1/w/w1/files', new FormData())).rejects.toMatchObject({
      code: 'UPLOAD_INVALID',
      status: 422,
    });
  });
});

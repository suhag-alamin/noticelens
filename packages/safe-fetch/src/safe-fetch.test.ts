import { describe, expect, it, vi } from 'vitest';
import { createSafeFetch, SafeFetchError } from './safe-fetch.js';

const PUBLIC_IP = '193.62.0.1';
const resolvePublic = async (): Promise<string[]> => [PUBLIC_IP];

function okResponse(body = 'ok', init: ResponseInit = {}): Response {
  return new Response(body, { status: 200, ...init });
}

async function rejection(promise: Promise<unknown>): Promise<SafeFetchError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof SafeFetchError) return error;
    throw error;
  }
  throw new Error('expected rejection');
}

describe('createSafeFetch', () => {
  it('fetches an allowlisted https host', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(okResponse('hello'));
    const safeFetch = createSafeFetch({
      allowHosts: ['api.ted.europa.eu'],
      fetchImpl,
      resolve: resolvePublic,
    });

    const response = await safeFetch('https://api.ted.europa.eu/v3/notices/search');

    expect(await response.text()).toBe('hello');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('rejects hosts outside the allowlist without fetching', async () => {
    const fetchImpl = vi.fn();
    const safeFetch = createSafeFetch({
      allowHosts: ['api.ted.europa.eu'],
      fetchImpl,
      resolve: resolvePublic,
    });

    const error = await rejection(safeFetch('https://evil.example.com/x'));

    expect(error.code).toBe('HOST_NOT_ALLOWED');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('rejects a lookalike host that only ends with an allowed name', async () => {
    const safeFetch = createSafeFetch({
      allowHosts: ['api.ted.europa.eu'],
      fetchImpl: vi.fn(),
      resolve: resolvePublic,
    });

    const error = await rejection(safeFetch('https://api.ted.europa.eu.evil.com/'));

    expect(error.code).toBe('HOST_NOT_ALLOWED');
  });

  it('rejects non https urls', async () => {
    const safeFetch = createSafeFetch({
      allowHosts: ['api.ted.europa.eu'],
      fetchImpl: vi.fn(),
      resolve: resolvePublic,
    });

    const error = await rejection(safeFetch('http://api.ted.europa.eu/'));

    expect(error.code).toBe('PROTOCOL_NOT_ALLOWED');
  });

  it('rejects invalid urls', async () => {
    const safeFetch = createSafeFetch({
      allowHosts: ['api.ted.europa.eu'],
      fetchImpl: vi.fn(),
      resolve: resolvePublic,
    });

    const error = await rejection(safeFetch('not a url'));

    expect(error.code).toBe('INVALID_URL');
  });

  it('rejects an allowlisted host that resolves to a private address', async () => {
    const fetchImpl = vi.fn();
    const safeFetch = createSafeFetch({
      allowHosts: ['api.ted.europa.eu'],
      fetchImpl,
      resolve: async () => ['10.0.0.5'],
    });

    const error = await rejection(safeFetch('https://api.ted.europa.eu/'));

    expect(error.code).toBe('PRIVATE_ADDRESS');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('rejects when any resolved address is private', async () => {
    const safeFetch = createSafeFetch({
      allowHosts: ['api.ted.europa.eu'],
      fetchImpl: vi.fn(),
      resolve: async () => [PUBLIC_IP, '127.0.0.1'],
    });

    const error = await rejection(safeFetch('https://api.ted.europa.eu/'));

    expect(error.code).toBe('PRIVATE_ADDRESS');
  });

  it('follows a redirect to the same host', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: '/v3/next' } }))
      .mockResolvedValueOnce(okResponse('done'));
    const safeFetch = createSafeFetch({
      allowHosts: ['api.ted.europa.eu'],
      fetchImpl,
      resolve: resolvePublic,
    });

    const response = await safeFetch('https://api.ted.europa.eu/v3/start');

    expect(await response.text()).toBe('done');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[1]?.[0]).toBe('https://api.ted.europa.eu/v3/next');
  });

  it('rejects a redirect to another host', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        new Response(null, { status: 302, headers: { location: 'https://evil.example.com/' } }),
      );
    const safeFetch = createSafeFetch({
      allowHosts: ['api.ted.europa.eu'],
      fetchImpl,
      resolve: resolvePublic,
    });

    const error = await rejection(safeFetch('https://api.ted.europa.eu/v3/start'));

    expect(error.code).toBe('REDIRECT_NOT_ALLOWED');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('stops after too many redirects', async () => {
    const fetchImpl = vi
      .fn()
      .mockImplementation(
        async () => new Response(null, { status: 302, headers: { location: '/loop' } }),
      );
    const safeFetch = createSafeFetch({
      allowHosts: ['api.ted.europa.eu'],
      fetchImpl,
      resolve: resolvePublic,
    });

    const error = await rejection(safeFetch('https://api.ted.europa.eu/loop'));

    expect(error.code).toBe('TOO_MANY_REDIRECTS');
  });

  it('rejects when content-length exceeds the cap', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(okResponse('x', { headers: { 'content-length': '2000' } }));
    const safeFetch = createSafeFetch({
      allowHosts: ['api.ted.europa.eu'],
      fetchImpl,
      resolve: resolvePublic,
      maxBytes: 1000,
    });

    const error = await rejection(safeFetch('https://api.ted.europa.eu/'));

    expect(error.code).toBe('RESPONSE_TOO_LARGE');
  });

  it('errors the body stream when it exceeds the cap without a content-length', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(okResponse('x'.repeat(5000)));
    const safeFetch = createSafeFetch({
      allowHosts: ['api.ted.europa.eu'],
      fetchImpl,
      resolve: resolvePublic,
      maxBytes: 1000,
    });

    const response = await safeFetch('https://api.ted.europa.eu/');

    await expect(response.text()).rejects.toThrow(/exceeds/);
  });

  it('aborts when the timeout elapses', async () => {
    const fetchImpl = vi.fn().mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
        }),
    );
    const safeFetch = createSafeFetch({
      allowHosts: ['api.ted.europa.eu'],
      fetchImpl,
      resolve: resolvePublic,
      timeoutMs: 20,
    });

    const error = await rejection(safeFetch('https://api.ted.europa.eu/'));

    expect(error.code).toBe('TIMEOUT');
  });

  it('forwards the caller abort signal', async () => {
    const controller = new AbortController();
    const fetchImpl = vi.fn().mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
        }),
    );
    const safeFetch = createSafeFetch({
      allowHosts: ['api.ted.europa.eu'],
      fetchImpl,
      resolve: resolvePublic,
    });

    const pending = rejection(
      safeFetch('https://api.ted.europa.eu/', { signal: controller.signal }),
    );
    controller.abort();

    expect((await pending).code).toBe('ABORTED');
  });

  it('never lets fetch follow redirects on its own', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(okResponse());
    const safeFetch = createSafeFetch({
      allowHosts: ['api.ted.europa.eu'],
      fetchImpl,
      resolve: resolvePublic,
    });

    await safeFetch('https://api.ted.europa.eu/');

    expect(fetchImpl.mock.calls[0]?.[1]).toMatchObject({ redirect: 'manual' });
  });
});

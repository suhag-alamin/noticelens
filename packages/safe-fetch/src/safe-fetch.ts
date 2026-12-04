import { lookup } from 'node:dns/promises';
import { isPrivateAddress } from './ip.js';

export const DEFAULT_TIMEOUT_MS = 15_000;
export const DEFAULT_MAX_BYTES = 10 * 1024 * 1024;
export const MAX_REDIRECTS = 3;

export type SafeFetchErrorCode =
  | 'INVALID_URL'
  | 'PROTOCOL_NOT_ALLOWED'
  | 'HOST_NOT_ALLOWED'
  | 'PRIVATE_ADDRESS'
  | 'REDIRECT_NOT_ALLOWED'
  | 'TOO_MANY_REDIRECTS'
  | 'RESPONSE_TOO_LARGE'
  | 'TIMEOUT'
  | 'ABORTED';

export class SafeFetchError extends Error {
  readonly code: SafeFetchErrorCode;

  constructor(code: SafeFetchErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'SafeFetchError';
    this.code = code;
  }
}

export interface SafeFetchOptions {
  allowHosts: readonly string[];
  timeoutMs?: number;
  maxBytes?: number;
  resolve?: (hostname: string) => Promise<string[]>;
  fetchImpl?: (url: string, init: RequestInit) => Promise<Response>;
}

export type SafeFetch = (url: string, init?: RequestInit) => Promise<Response>;

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

async function defaultResolve(hostname: string): Promise<string[]> {
  const records = await lookup(hostname, { all: true });
  return records.map((record) => record.address);
}

function parseUrl(raw: string): URL {
  try {
    return new URL(raw);
  } catch (error) {
    throw new SafeFetchError('INVALID_URL', 'Invalid URL', { cause: error });
  }
}

function limitBody(response: Response, maxBytes: number): Response {
  if (!response.body) return response;
  let received = 0;
  const limiter = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      received += chunk.byteLength;
      if (received > maxBytes) {
        controller.error(
          new SafeFetchError('RESPONSE_TOO_LARGE', `Response body exceeds ${maxBytes} bytes`),
        );
        return;
      }
      controller.enqueue(chunk);
    },
  });
  return new Response(response.body.pipeThrough(limiter), {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

function toSafeFetchError(
  error: unknown,
  signal: AbortSignal,
  callerSignal?: AbortSignal | null,
): unknown {
  if (error instanceof SafeFetchError) return error;
  if (callerSignal?.aborted)
    return new SafeFetchError('ABORTED', 'Request aborted by caller', { cause: error });
  if (signal.aborted) return new SafeFetchError('TIMEOUT', 'Request timed out', { cause: error });
  return error;
}

export function createSafeFetch(options: SafeFetchOptions): SafeFetch {
  const allowHosts = new Set(options.allowHosts.map((host) => host.toLowerCase()));
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const resolve = options.resolve ?? defaultResolve;
  const fetchImpl = options.fetchImpl ?? ((url, init) => fetch(url, init));

  async function assertAllowed(url: URL): Promise<void> {
    if (url.protocol !== 'https:') {
      throw new SafeFetchError('PROTOCOL_NOT_ALLOWED', `Protocol ${url.protocol} is not allowed`);
    }
    const hostname = url.hostname.toLowerCase();
    if (!allowHosts.has(hostname)) {
      throw new SafeFetchError('HOST_NOT_ALLOWED', `Host ${hostname} is not allowlisted`);
    }
    const addresses = await resolve(hostname);
    if (addresses.length === 0 || addresses.some(isPrivateAddress)) {
      throw new SafeFetchError('PRIVATE_ADDRESS', `Host ${hostname} resolves to a private address`);
    }
  }

  return async (rawUrl, init = {}) => {
    const callerSignal = init.signal;
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const signal = callerSignal ? AbortSignal.any([callerSignal, timeoutSignal]) : timeoutSignal;
    try {
      let current = parseUrl(rawUrl);
      for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
        await assertAllowed(current);
        signal.throwIfAborted();
        const response = await fetchImpl(current.toString(), {
          ...init,
          redirect: 'manual',
          signal,
        });
        if (!REDIRECT_STATUSES.has(response.status)) {
          const declared = Number(response.headers.get('content-length'));
          if (Number.isFinite(declared) && declared > maxBytes) {
            await response.body?.cancel();
            throw new SafeFetchError(
              'RESPONSE_TOO_LARGE',
              `Declared length ${declared} exceeds ${maxBytes} bytes`,
            );
          }
          return limitBody(response, maxBytes);
        }
        const location = response.headers.get('location');
        await response.body?.cancel();
        if (!location)
          throw new SafeFetchError('REDIRECT_NOT_ALLOWED', 'Redirect without a location');
        const next = new URL(location, current);
        if (next.hostname.toLowerCase() !== current.hostname.toLowerCase()) {
          throw new SafeFetchError(
            'REDIRECT_NOT_ALLOWED',
            `Redirect to ${next.hostname} is not allowed`,
          );
        }
        current = next;
      }
      throw new SafeFetchError('TOO_MANY_REDIRECTS', `More than ${MAX_REDIRECTS} redirects`);
    } catch (error) {
      throw toSafeFetchError(error, timeoutSignal, callerSignal);
    }
  };
}

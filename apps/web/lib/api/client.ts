const CSRF_COOKIE = 'tl_csrf';
const CSRF_HEADER = 'x-csrf-token';
const CSRF_ENDPOINT = '/api/v1/csrf';
const FORBIDDEN = 403;

export class ApiClientError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly requestId?: string,
    readonly retryAfterSeconds?: number,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

export interface ApiClientOptions {
  fetchImpl?: typeof fetch;
  readCookie?: (name: string) => string | undefined;
}

interface ErrorFields {
  code?: unknown;
  message?: unknown;
  requestId?: unknown;
  details?: unknown;
}

function browserCookie(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const entry = document.cookie.split('; ').find((part) => part.startsWith(`${name}=`));
  return entry ? entry.slice(name.length + 1) : undefined;
}

function asText(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

async function readErrorFields(response: Response): Promise<ErrorFields> {
  try {
    const body = (await response.json()) as { error?: ErrorFields } & ErrorFields;
    return body.error ?? body;
  } catch {
    return {};
  }
}

async function toError(response: Response): Promise<ApiClientError> {
  const retryAfter = Number(response.headers.get('retry-after'));
  const fields = await readErrorFields(response);
  return new ApiClientError(
    response.status,
    asText(fields.code) ?? 'UNKNOWN',
    asText(fields.message) ?? 'Something went wrong. Try again in a moment.',
    asText(fields.requestId),
    Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined,
    asRecord(fields.details),
  );
}

export function createApiClient(options: ApiClientOptions = {}) {
  const fetchImpl = options.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const readCookie = options.readCookie ?? browserCookie;

  async function csrfToken(forceRefresh: boolean): Promise<string> {
    const existing = forceRefresh ? undefined : readCookie(CSRF_COOKIE);
    if (existing) return existing;
    const response = await fetchImpl(CSRF_ENDPOINT, { method: 'GET', credentials: 'same-origin' });
    if (!response.ok) throw await toError(response);
    const body = (await response.json()) as { csrfToken: string };
    return body.csrfToken;
  }

  async function send(
    method: string,
    path: string,
    body: unknown,
    forceRefresh: boolean,
    signal?: AbortSignal,
  ): Promise<Response> {
    const headers = new Headers();
    if (method !== 'GET') headers.set(CSRF_HEADER, await csrfToken(forceRefresh));
    const init: RequestInit = { method, headers, credentials: 'same-origin' };
    if (signal) init.signal = signal;
    if (body instanceof FormData) {
      init.body = body;
    } else if (body !== undefined) {
      headers.set('content-type', 'application/json');
      init.body = JSON.stringify(body);
    }
    return fetchImpl(path, init);
  }

  async function request<T>(method: string, path: string, body?: unknown): Promise<T | null> {
    let response = await send(method, path, body, false);
    if (response.status === FORBIDDEN && method !== 'GET') {
      const error = await toError(response.clone());
      if (error.code === 'FORBIDDEN') response = await send(method, path, body, true);
    }
    if (!response.ok) throw await toError(response);
    const text = await response.text();
    return text ? (JSON.parse(text) as T) : null;
  }

  async function stream(path: string, body: unknown, signal: AbortSignal): Promise<Response> {
    let response = await send('POST', path, body, false, signal);
    if (response.status === FORBIDDEN) {
      const error = await toError(response.clone());
      if (error.code === 'FORBIDDEN') response = await send('POST', path, body, true, signal);
    }
    if (!response.ok) throw await toError(response);
    return response;
  }

  return {
    postStream: stream,
    get: <T = unknown>(path: string) => request<T>('GET', path),
    post: <T = unknown>(path: string, body?: unknown) => request<T>('POST', path, body),
    postForm: <T = unknown>(path: string, form: FormData) => request<T>('POST', path, form),
    put: <T = unknown>(path: string, body?: unknown) => request<T>('PUT', path, body),
    patch: <T = unknown>(path: string, body?: unknown) => request<T>('PATCH', path, body),
    delete: <T = unknown>(path: string) => request<T>('DELETE', path),
  };
}

export const apiClient = createApiClient();

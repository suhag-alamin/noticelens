import { SafeFetchError, type SafeFetch } from '@noticelens/safe-fetch';
import { z } from 'zod';
import { countryAlpha2ToAlpha3 } from './countries.js';

export const TED_PAGE_SIZE = 250;
export const TED_MAX_RETRIES = 3;
export const TED_BASE_BACKOFF_MS = 2_000;
export const TED_MAX_RETRY_AFTER_MS = 120_000;

export const TED_FIELDS = [
  'publication-number',
  'notice-type',
  'form-type',
  'procedure-type',
  'official-language',
  'notice-title',
  'title-proc',
  'description-proc',
  'title-lot',
  'description-lot',
  'buyer-name',
  'buyer-country',
  'buyer-city',
  'classification-cpv',
  'place-of-performance',
  'estimated-value-proc',
  'estimated-value-cur-proc',
  'estimated-value-lot',
  'estimated-value-cur-lot',
  'publication-date',
  'deadline-receipt-tender-date-lot',
  'identifier-lot',
  'document-url-lot',
  'links',
] as const;

export interface TedScope {
  cpvPrefixes: readonly string[];
  countries: readonly string[];
}

export type TedNotice = Record<string, unknown>;

export class TedApiError extends Error {
  readonly status: number | null;
  readonly retryable: boolean;
  readonly retryAfterMs: number | null;

  constructor(
    message: string,
    options: {
      status?: number | null;
      retryable?: boolean;
      retryAfterMs?: number | null;
      cause?: unknown;
    } = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'TedApiError';
    this.status = options.status ?? null;
    this.retryable = options.retryable ?? false;
    this.retryAfterMs = options.retryAfterMs ?? null;
  }
}

const responseSchema = z.object({
  notices: z.array(z.record(z.string(), z.unknown())),
  iterationNextToken: z.string().min(1).nullish(),
  totalNoticeCount: z.number().optional(),
  timedOut: z.boolean().optional(),
});

function formatDay(date: Date): string {
  return date.toISOString().slice(0, 10).replaceAll('-', '');
}

export function buildTedQuery(scope: TedScope, from: Date, to: Date): string {
  const parts = [`publication-date>=${formatDay(from)}`, `publication-date<=${formatDay(to)}`];
  if (scope.cpvPrefixes.length > 0) {
    const cpv = scope.cpvPrefixes.map((prefix) => {
      if (!/^\d{2,8}$/.test(prefix)) throw new Error(`Invalid cpv prefix: ${prefix}`);
      return `classification-cpv=${prefix}*`;
    });
    parts.push(`(${cpv.join(' OR ')})`);
  }
  if (scope.countries.length > 0) {
    const countries = scope.countries.map((code) => {
      const alpha3 = countryAlpha2ToAlpha3(code);
      if (!alpha3) throw new Error(`Unknown country code: ${code}`);
      return alpha3;
    });
    parts.push(`buyer-country IN (${countries.join(' ')})`);
  }
  return parts.join(' AND ');
}

export function parseRetryAfterMs(header: string | null, nowMs: number): number | null {
  if (!header) return null;
  const trimmed = header.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed) * 1000;
  const date = Date.parse(trimmed);
  return Number.isNaN(date) ? null : Math.max(0, date - nowMs);
}

export interface TokenBucketOptions {
  ratePerSec: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export class TokenBucket {
  private nextAt = 0;
  private readonly intervalMs: number;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(options: TokenBucketOptions) {
    this.intervalMs = 1000 / options.ratePerSec;
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? defaultSleep;
  }

  async acquire(): Promise<void> {
    const current = this.now();
    const start = Math.max(current, this.nextAt);
    this.nextAt = start + this.intervalMs;
    if (start > current) await this.sleep(start - current);
  }
}

export interface TedClientOptions {
  safeFetch: SafeFetch;
  url: string;
  ratePerSec: number;
  maxRetries?: number;
  baseBackoffMs?: number;
  pageSize?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

export class TedClient {
  private readonly bucket: TokenBucket;
  private readonly maxRetries: number;
  private readonly baseBackoffMs: number;
  private readonly pageSize: number;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly options: TedClientOptions) {
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? defaultSleep;
    this.bucket = new TokenBucket({
      ratePerSec: options.ratePerSec,
      now: this.now,
      sleep: this.sleep,
    });
    this.maxRetries = options.maxRetries ?? TED_MAX_RETRIES;
    this.baseBackoffMs = options.baseBackoffMs ?? TED_BASE_BACKOFF_MS;
    this.pageSize = options.pageSize ?? TED_PAGE_SIZE;
  }

  iterate(
    scope: TedScope,
    from: Date,
    to: Date,
    signal?: AbortSignal,
  ): AsyncGenerator<TedNotice[]> {
    return this.iterateQuery(buildTedQuery(scope, from, to), this.pageSize, signal);
  }

  async fetchNotice(publicationNumber: string, signal?: AbortSignal): Promise<TedNotice | null> {
    if (!/^\d+-\d{4}$/.test(publicationNumber))
      throw new Error(`Invalid publication number: ${publicationNumber}`);
    for await (const notices of this.iterateQuery(
      `publication-number=${publicationNumber}`,
      1,
      signal,
    )) {
      return notices[0] ?? null;
    }
    return null;
  }

  private async *iterateQuery(
    query: string,
    limit: number,
    signal?: AbortSignal,
  ): AsyncGenerator<TedNotice[]> {
    const seenTokens = new Set<string>();
    let token: string | undefined;
    while (!signal?.aborted) {
      const page = await this.fetchPage(query, limit, token, signal);
      if (page.notices.length > 0) yield page.notices;
      const next = page.iterationNextToken ?? undefined;
      if (!next || page.notices.length === 0) return;
      if (seenTokens.has(next)) throw new TedApiError('TED returned a repeated iteration token');
      seenTokens.add(next);
      token = next;
    }
  }

  private async fetchPage(
    query: string,
    limit: number,
    token: string | undefined,
    signal?: AbortSignal,
  ) {
    const body = JSON.stringify({
      query,
      fields: TED_FIELDS,
      limit,
      paginationMode: 'ITERATION',
      ...(token ? { iterationNextToken: token } : {}),
    });
    let lastError: TedApiError | null = null;
    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      await this.bucket.acquire();
      try {
        return await this.request(body, signal);
      } catch (error) {
        const failure = this.toTedError(error);
        if (!failure.retryable || attempt === this.maxRetries) throw failure;
        lastError = failure;
        await this.sleep(this.retryDelayMs(failure, attempt));
      }
    }
    throw lastError ?? new TedApiError('TED request failed');
  }

  private async request(body: string, signal?: AbortSignal) {
    const response = await this.options.safeFetch(this.options.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body,
      ...(signal ? { signal } : {}),
    });
    if (response.status === 429 || response.status >= 500) {
      const retryAfterMs = parseRetryAfterMs(response.headers.get('retry-after'), this.now());
      await response.body?.cancel();
      throw new RetryableStatus(response.status, retryAfterMs);
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new TedApiError(`TED responded with ${response.status}`, { status: response.status });
    }
    const parsed = responseSchema.safeParse(await response.json());
    if (!parsed.success) throw new TedApiError('TED returned an unexpected response shape');
    if (parsed.data.timedOut)
      throw new TedApiError('TED reported a server side timeout', { retryable: true });
    return parsed.data;
  }

  private toTedError(error: unknown): TedApiError {
    if (error instanceof TedApiError) return error;
    if (error instanceof RetryableStatus) {
      return new TedApiError(`TED responded with ${error.status}`, {
        status: error.status,
        retryable: true,
        retryAfterMs: error.retryAfterMs,
      });
    }
    if (error instanceof Error && error.name === 'SyntaxError') {
      return new TedApiError('TED returned invalid JSON', { cause: error });
    }
    const isTransient = !(error instanceof SafeFetchError) || error.code === 'TIMEOUT';
    return new TedApiError('TED request failed', { retryable: isTransient, cause: error });
  }

  private retryDelayMs(error: TedApiError, attempt: number): number {
    if (error.retryAfterMs !== null) return Math.min(error.retryAfterMs, TED_MAX_RETRY_AFTER_MS);
    return this.baseBackoffMs * 2 ** attempt;
  }
}

class RetryableStatus extends Error {
  constructor(
    readonly status: number,
    readonly retryAfterMs: number | null,
  ) {
    super(`retryable status ${status}`);
  }
}

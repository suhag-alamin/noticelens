import { SafeFetchError } from '@noticelens/safe-fetch';
import { describe, expect, it, vi } from 'vitest';
import {
  TedApiError,
  TedClient,
  TokenBucket,
  buildTedQuery,
  parseRetryAfterMs,
  TED_FIELDS,
} from './ted.client.js';

const URL_ = 'https://api.ted.europa.eu/v3/notices/search';
const SCOPE = { cpvPrefixes: ['72', '48'], countries: ['DE', 'AT'] };

function page(notices: unknown[], token?: string, extra: Record<string, unknown> = {}): Response {
  return new Response(
    JSON.stringify({ notices, iterationNextToken: token, totalNoticeCount: 99, ...extra }),
    {
      status: 200,
      headers: { 'content-type': 'application/json' },
    },
  );
}

function makeClient(
  responses: Array<Response | Error>,
  overrides: Partial<ConstructorParameters<typeof TedClient>[0]> = {},
) {
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  const queue = [...responses];
  const safeFetch = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init?.body)) as Record<string, unknown> });
    const next = queue.shift();
    if (!next) throw new Error('no more responses');
    if (next instanceof Error) throw next;
    return next;
  });
  const sleep = vi.fn(async () => undefined);
  let fakeNow = 0;
  const now = () => (fakeNow += 10_000);
  const client = new TedClient({
    safeFetch,
    url: URL_,
    ratePerSec: 1,
    sleep,
    now,
    baseBackoffMs: 10,
    ...overrides,
  });
  return { client, calls, sleep, safeFetch };
}

async function collect(iterable: AsyncIterable<unknown[]>): Promise<unknown[][]> {
  const pages: unknown[][] = [];
  for await (const items of iterable) pages.push(items);
  return pages;
}

const FROM = new Date('2026-11-28T10:00:00Z');
const TO = new Date('2026-12-02T23:00:00Z');

describe('buildTedQuery', () => {
  it('builds dates, cpv prefixes and countries', () => {
    const query = buildTedQuery(SCOPE, FROM, TO);

    expect(query).toBe(
      'publication-date>=20261128 AND publication-date<=20261202 AND (classification-cpv=72* OR classification-cpv=48*) AND buyer-country IN (DEU AUT)',
    );
  });

  it('omits the country filter when no countries are configured', () => {
    expect(buildTedQuery({ cpvPrefixes: ['72'], countries: [] }, FROM, TO)).not.toContain(
      'buyer-country',
    );
  });

  it('rejects a cpv prefix that is not digits', () => {
    expect(() => buildTedQuery({ cpvPrefixes: ['72 OR 1=1'], countries: [] }, FROM, TO)).toThrow(
      /cpv/i,
    );
  });

  it('rejects an unknown country code', () => {
    expect(() => buildTedQuery({ cpvPrefixes: ['72'], countries: ['ZZ'] }, FROM, TO)).toThrow(
      /country/i,
    );
  });
});

describe('parseRetryAfterMs', () => {
  it('parses seconds', () => {
    expect(parseRetryAfterMs('7', 0)).toBe(7000);
  });

  it('parses an http date relative to now', () => {
    const now = Date.parse('2026-12-03T10:00:00Z');

    expect(parseRetryAfterMs('Thu, 03 Dec 2026 10:00:05 GMT', now)).toBe(5000);
  });

  it('returns null for garbage or missing values', () => {
    expect(parseRetryAfterMs('soon', 0)).toBeNull();
    expect(parseRetryAfterMs(null, 0)).toBeNull();
  });
});

describe('TokenBucket', () => {
  it('spaces acquisitions by the configured interval', async () => {
    let now = 0;
    const waits: number[] = [];
    const bucket = new TokenBucket({
      ratePerSec: 1,
      now: () => now,
      sleep: async (ms) => {
        waits.push(ms);
        now += ms;
      },
    });

    await bucket.acquire();
    await bucket.acquire();
    await bucket.acquire();

    expect(waits).toEqual([1000, 1000]);
  });
});

describe('TedClient.iterate', () => {
  it('follows the iteration token across pages and stops without a token', async () => {
    const { client, calls } = makeClient([
      page([{ a: 1 }, { a: 2 }], 'tok1'),
      page([{ a: 3 }], 'tok2'),
      page([]),
    ]);

    const pages = await collect(client.iterate(SCOPE, FROM, TO));

    expect(pages).toEqual([[{ a: 1 }, { a: 2 }], [{ a: 3 }]]);
    expect(calls).toHaveLength(3);
    expect(calls[0]?.body).toMatchObject({
      paginationMode: 'ITERATION',
      limit: 250,
      fields: TED_FIELDS,
    });
    expect(calls[0]?.body.iterationNextToken).toBeUndefined();
    expect(calls[1]?.body.iterationNextToken).toBe('tok1');
    expect(calls[2]?.body.iterationNextToken).toBe('tok2');
  });

  it('stops when a page has notices but no next token', async () => {
    const { client, calls } = makeClient([page([{ a: 1 }])]);

    const pages = await collect(client.iterate(SCOPE, FROM, TO));

    expect(pages).toHaveLength(1);
    expect(calls).toHaveLength(1);
  });

  it('retries on 429 and honors Retry-After', async () => {
    const throttled = new Response('slow down', { status: 429, headers: { 'retry-after': '3' } });
    const { client, sleep } = makeClient([throttled, page([{ a: 1 }])]);

    const pages = await collect(client.iterate(SCOPE, FROM, TO));

    expect(pages).toEqual([[{ a: 1 }]]);
    expect(sleep).toHaveBeenCalledWith(3000);
  });

  it('retries on 5xx with exponential backoff', async () => {
    const { client, sleep } = makeClient([
      new Response('x', { status: 503 }),
      new Response('x', { status: 502 }),
      page([{ a: 1 }]),
    ]);

    await collect(client.iterate(SCOPE, FROM, TO));

    expect(sleep).toHaveBeenNthCalledWith(1, 10);
    expect(sleep).toHaveBeenNthCalledWith(2, 20);
  });

  it('throws a retryable error after the retries are exhausted', async () => {
    const { client } = makeClient(
      [
        new Response('x', { status: 500 }),
        new Response('x', { status: 500 }),
        new Response('x', { status: 500 }),
      ],
      { maxRetries: 2 },
    );

    const error = await collect(client.iterate(SCOPE, FROM, TO)).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(TedApiError);
    expect((error as TedApiError).status).toBe(500);
  });

  it('does not retry other 4xx responses', async () => {
    const { client, safeFetch } = makeClient([
      new Response('bad field', { status: 400 }),
      page([]),
    ]);

    const error = await collect(client.iterate(SCOPE, FROM, TO)).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(TedApiError);
    expect(safeFetch).toHaveBeenCalledTimes(1);
  });

  it('treats timedOut pages as retryable failures', async () => {
    const { client } = makeClient([page([], undefined, { timedOut: true }), page([{ a: 1 }])]);

    const pages = await collect(client.iterate(SCOPE, FROM, TO));

    expect(pages).toEqual([[{ a: 1 }]]);
  });

  it('does not retry SafeFetch policy errors', async () => {
    const { client, safeFetch } = makeClient([
      new SafeFetchError('HOST_NOT_ALLOWED', 'blocked'),
      page([]),
    ]);

    const error = await collect(client.iterate(SCOPE, FROM, TO)).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(TedApiError);
    expect((error as TedApiError).retryable).toBe(false);
    expect(safeFetch).toHaveBeenCalledTimes(1);
  });

  it('retries a SafeFetch timeout', async () => {
    const { client } = makeClient([new SafeFetchError('TIMEOUT', 'slow'), page([{ a: 1 }])]);

    expect(await collect(client.iterate(SCOPE, FROM, TO))).toEqual([[{ a: 1 }]]);
  });

  it('retries network errors', async () => {
    const { client } = makeClient([new Error('socket hang up'), page([{ a: 1 }])]);

    const pages = await collect(client.iterate(SCOPE, FROM, TO));

    expect(pages).toEqual([[{ a: 1 }]]);
  });

  it('fails on an invalid response shape', async () => {
    const { client } = makeClient([new Response(JSON.stringify({ nope: true }), { status: 200 })]);

    await expect(collect(client.iterate(SCOPE, FROM, TO))).rejects.toBeInstanceOf(TedApiError);
  });

  it('fails when the api repeats the same token', async () => {
    const { client } = makeClient([page([{ a: 1 }], 'same'), page([{ a: 2 }], 'same')]);

    await expect(collect(client.iterate(SCOPE, FROM, TO))).rejects.toThrow(/token/i);
  });

  it('waits on the rate limiter before every request', async () => {
    let now = 0;
    const waits: number[] = [];
    const { client } = makeClient([page([{ a: 1 }], 't'), page([{ a: 2 }])], {
      ratePerSec: 1,
      now: () => now,
      sleep: async (ms: number) => {
        waits.push(ms);
        now += ms;
      },
    });

    await collect(client.iterate(SCOPE, FROM, TO));

    expect(waits).toEqual([1000]);
  });

  it('stops when the abort signal fires', async () => {
    const controller = new AbortController();
    const { client, safeFetch } = makeClient([page([{ a: 1 }], 't'), page([{ a: 2 }])]);

    const seen: unknown[][] = [];
    for await (const items of client.iterate(SCOPE, FROM, TO, controller.signal)) {
      seen.push(items);
      controller.abort();
    }

    expect(seen).toHaveLength(1);
    expect(safeFetch).toHaveBeenCalledTimes(1);
  });
});

describe('TedClient.fetchNotice', () => {
  it('queries by publication number and returns the notice', async () => {
    const { client, calls } = makeClient([page([{ 'publication-number': '123456-2026' }])]);

    const notice = await client.fetchNotice('123456-2026');

    expect(notice).toEqual({ 'publication-number': '123456-2026' });
    expect(calls[0]?.body.query).toBe('publication-number=123456-2026');
    expect(calls[0]?.body.limit).toBe(1);
  });

  it('returns null when TED does not know the notice', async () => {
    const { client } = makeClient([page([])]);

    expect(await client.fetchNotice('123456-2026')).toBeNull();
  });

  it('rejects a publication number that is not in the expected format', async () => {
    const { client, safeFetch } = makeClient([]);

    await expect(client.fetchNotice('1 OR 1=1')).rejects.toThrow(/publication number/i);
    expect(safeFetch).not.toHaveBeenCalled();
  });
});

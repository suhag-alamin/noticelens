import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const FIXTURES = join(import.meta.dirname, 'fixtures/ted');

export type RawNotice = Record<string, unknown>;

export interface RawPage {
  notices: RawNotice[];
  iterationNextToken: string | null;
  totalNoticeCount?: number;
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

export function loadWindowPages(): RawPage[] {
  const dir = join(FIXTURES, 'window');
  return readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => readJson<RawPage>(join(dir, name)));
}

export function loadVariedNotices(): RawNotice[] {
  const dir = join(FIXTURES, 'varied');
  return readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => readJson<RawNotice>(join(dir, name)));
}

export interface FixtureFetchOptions {
  pages?: RawPage[];
  delayMs?: number;
  failOnRequest?: number;
}

export interface FixtureFetch {
  safeFetch: (url: string, init?: RequestInit) => Promise<Response>;
  queries: string[];
}

export function createFixtureFetch(options: FixtureFetchOptions = {}): FixtureFetch {
  const pages = options.pages ?? loadWindowPages();
  const queries: string[] = [];
  let requests = 0;
  const safeFetch = async (_url: string, init?: RequestInit): Promise<Response> => {
    requests += 1;
    const body = JSON.parse(String(init?.body)) as { query: string; iterationNextToken?: string };
    queries.push(body.query);
    if (options.delayMs) await new Promise((resolve) => setTimeout(resolve, options.delayMs));
    if (options.failOnRequest === requests)
      return new Response('upstream failure', { status: 500 });
    const index = body.iterationNextToken
      ? Number(body.iterationNextToken.replace('fixture-token-', '')) - 1
      : 0;
    const page = pages[index];
    return new Response(JSON.stringify(page ?? { notices: [], iterationNextToken: null }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  return { safeFetch, queries };
}

export function allNotices(pages: RawPage[] = loadWindowPages()): RawNotice[] {
  return pages.flatMap((page) => page.notices);
}

export function withNotice(
  pages: RawPage[],
  publicationNumber: string,
  patch: (notice: RawNotice) => RawNotice,
): RawPage[] {
  return pages.map((page) => ({
    ...page,
    notices: page.notices.map((notice) =>
      notice['publication-number'] === publicationNumber ? patch(notice) : notice,
    ),
  }));
}

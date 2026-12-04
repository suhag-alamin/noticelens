import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createSafeFetch } from '@noticelens/safe-fetch';
import { buildTedQuery, TED_FIELDS, type TedScope } from '../ingest/ted.client.js';

const TED_URL = 'https://api.ted.europa.eu/v3/notices/search';
const FIXTURE_DIR = resolve(process.cwd(), 'test/fixtures/ted');
const WINDOW_SCOPE: TedScope = { cpvPrefixes: ['72'], countries: ['DE', 'AT', 'NL'] };
const VARIED_SCOPE: TedScope = { cpvPrefixes: ['72', '48', '79', '71'], countries: [] };
const WINDOW_PAGE_SIZE = 50;
const VARIED_COUNT = 20;
const DEFAULT_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
const PAUSE_MS = 1_000;

const safeFetch = createSafeFetch({ allowHosts: ['api.ted.europa.eu'] });

interface RawPage {
  notices: Array<Record<string, unknown>>;
  iterationNextToken?: string | null;
  totalNoticeCount?: number;
}

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

const pause = (): Promise<void> => new Promise((done) => setTimeout(done, PAUSE_MS));

async function post(query: string, limit: number, token?: string): Promise<RawPage> {
  const response = await safeFetch(TED_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      query,
      fields: TED_FIELDS,
      limit,
      paginationMode: 'ITERATION',
      ...(token ? { iterationNextToken: token } : {}),
    }),
  });
  if (!response.ok) throw new Error(`TED responded with ${response.status}`);
  return (await response.json()) as RawPage;
}

async function recordWindow(from: Date, to: Date): Promise<number> {
  const query = buildTedQuery(WINDOW_SCOPE, from, to);
  const dir = join(FIXTURE_DIR, 'window');
  await mkdir(dir, { recursive: true });
  let token: string | undefined;
  let index = 0;
  let total = 0;
  do {
    index += 1;
    const page = await post(query, WINDOW_PAGE_SIZE, token);
    const next = page.notices.length > 0 ? (page.iterationNextToken ?? null) : null;
    const stored = { ...page, iterationNextToken: next ? `fixture-token-${index + 1}` : null };
    await writeFile(
      join(dir, `page-${String(index).padStart(3, '0')}.json`),
      `${JSON.stringify(stored, null, 2)}\n`,
    );
    total += page.notices.length;
    token = next ?? undefined;
    if (token) await pause();
  } while (token);
  return total;
}

function pickVaried(notices: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
  const sorted = [...notices].sort((a, b) =>
    String(a['publication-number']).localeCompare(String(b['publication-number'])),
  );
  const language = (notice: Record<string, unknown>): string =>
    String((notice['official-language'] as string[] | undefined)?.[0] ?? 'none');
  const type = (notice: Record<string, unknown>): string => String(notice['notice-type'] ?? 'none');
  const seenLanguages = new Set<string>();
  const seenTypes = new Set<string>();
  const picked: Array<Record<string, unknown>> = [];
  for (const notice of sorted) {
    if (picked.length >= VARIED_COUNT) break;
    if (seenLanguages.has(language(notice)) && seenTypes.has(type(notice))) continue;
    seenLanguages.add(language(notice));
    seenTypes.add(type(notice));
    picked.push(notice);
  }
  for (const notice of sorted) {
    if (picked.length >= VARIED_COUNT) break;
    if (!picked.includes(notice)) picked.push(notice);
  }
  return picked;
}

async function recordVaried(from: Date, to: Date): Promise<number> {
  const page = await post(buildTedQuery(VARIED_SCOPE, from, to), 250);
  const picked = pickVaried(page.notices);
  const dir = join(FIXTURE_DIR, 'varied');
  await mkdir(dir, { recursive: true });
  for (const notice of picked) {
    await writeFile(
      join(dir, `${String(notice['publication-number'])}.json`),
      `${JSON.stringify(notice, null, 2)}\n`,
    );
  }
  return picked.length;
}

async function main(): Promise<void> {
  if (!process.argv.includes('--record')) {
    process.stdout.write(
      'Usage: record-ted --record [--days 3]\nRecords real TED responses into test/fixtures/ted.\n',
    );
    return;
  }
  const days = Number(argValue('--days') ?? DEFAULT_DAYS);
  const to = new Date(Date.now() - DAY_MS);
  const from = new Date(to.getTime() - (days - 1) * DAY_MS);
  await rm(join(FIXTURE_DIR, 'window'), { recursive: true, force: true });
  await rm(join(FIXTURE_DIR, 'varied'), { recursive: true, force: true });
  const windowCount = await recordWindow(from, to);
  await pause();
  const variedCount = await recordVaried(from, to);
  const files = await readdir(join(FIXTURE_DIR, 'window'));
  process.stdout.write(
    `Recorded ${windowCount} window notices in ${files.length} pages and ${variedCount} varied notices (${from.toISOString().slice(0, 10)} to ${to.toISOString().slice(0, 10)}).\n`,
  );
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});

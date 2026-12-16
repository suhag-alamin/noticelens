import { randomUUID } from 'node:crypto';
import { toVectorLiteral } from '@noticelens/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chatRetrievalQuery, type ChatChunkRow } from '../src/chat/chat-sql';
import { type AuthHarness, bootAuthApp } from './helpers/auth-harness';

const DIMENSIONS = 384;

function atAngle(theta: number): number[] {
  const vector = new Array<number>(DIMENSIONS).fill(0);
  vector[0] = Math.cos(theta);
  vector[1] = Math.sin(theta);
  return vector;
}

describe('chat retrieval SQL', () => {
  let harness: AuthHarness;
  let versionA = '';
  let versionB = '';

  async function addVersion(chunks: Array<{ section: string; content: string; theta: number }>): Promise<string> {
    const buyer = await harness.admin.query<{ id: string }>(
      'insert into buyers (country, name, normalized_name) values ($1, $2, $3) returning id',
      ['DE', 'Buyer', `buyer ${randomUUID()}`],
    );
    const tender = await harness.admin.query<{ id: string }>(
      'insert into tenders (ted_publication_number, buyer_id) values ($1, $2) returning id',
      [`2026-${randomUUID().slice(0, 8)}`, buyer.rows[0]?.id],
    );
    const version = await harness.admin.query<{ id: string }>(
      `insert into tender_versions (tender_id, content_hash, raw, title_original, title_en, country, cpv_codes,
         currency, published_at, ted_url, pipeline_state)
       values ($1, $2, '{}'::jsonb, 'T', 'T', 'DE', ARRAY['72212000'], 'EUR', now(), 'https://ted.europa.eu/x', 'embedded')
       returning id`,
      [tender.rows[0]?.id, randomUUID()],
    );
    const versionId = version.rows[0]?.id ?? '';
    for (const [ord, chunk] of chunks.entries()) {
      await harness.admin.query(
        `insert into tender_chunks (tender_version_id, ord, section, content, char_start, char_end, embedding)
         values ($1, $2, $3, $4, 0, $5, $6::vector)`,
        [versionId, ord, chunk.section, chunk.content, chunk.content.length, toVectorLiteral(atAngle(chunk.theta))],
      );
    }
    return versionId;
  }

  async function retrieve(versionId: string, question: string, theta: number, keep = 5): Promise<ChatChunkRow[]> {
    const query = chatRetrievalQuery({
      embedding: atAngle(theta),
      question,
      tenderVersionId: versionId,
      legLimit: 8,
      keep,
    });
    const result = await harness.admin.query<ChatChunkRow>(query.text, query.values as unknown[]);
    return result.rows;
  }

  beforeAll(async () => {
    harness = await bootAuthApp();
    versionA = await addVersion([
      { section: 'description', content: 'The buyer wants a case management system.', theta: 0.1 },
      { section: 'criteria', content: 'Award criteria are quality 60 percent and price 40 percent.', theta: 0.8 },
      { section: 'conditions', content: 'Bidders must hold ISO 9001 certification.', theta: 1.4 },
      ...Array.from({ length: 8 }, (_, index) => ({
        section: 'lots',
        content: `Lot ${index} covers hosting region ${index}.`,
        theta: 2 + index * 0.1,
      })),
    ]);
    versionB = await addVersion([
      { section: 'description', content: 'Other notice about ISO 9001 and quality price criteria.', theta: 0.1 },
    ]);
  });

  afterAll(async () => {
    await harness.close();
  });

  it('never returns chunks of another tender version', async () => {
    const rows = await retrieve(versionA, 'ISO 9001 quality price', 0.1);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => !row.content.startsWith('Other notice'))).toBe(true);
    const other = await retrieve(versionB, 'ISO 9001', 0.1);
    expect(other).toHaveLength(1);
  });

  it('keeps the top five, ordered by fused score', async () => {
    const rows = await retrieve(versionA, 'ISO 9001 certification', 1.4);
    expect(rows).toHaveLength(5);
    expect(rows[0]?.section).toBe('conditions');
    const scores = rows.map((row) => row.rrf);
    expect([...scores].sort((a, b) => b - a)).toEqual(scores);
  });

  it('ranks a chunk that is both near and a keyword hit above a vector only chunk', async () => {
    const rows = await retrieve(versionA, 'quality price', 0.85);
    expect(rows[0]?.section).toBe('criteria');
  });

  it('returns an exact similarity for a keyword only hit', async () => {
    const rows = await retrieve(versionA, 'hosting', 0.1);
    const lot = rows.find((row) => row.section === 'lots');
    expect(lot?.similarity).toBeTypeOf('number');
    expect(lot?.similarity).toBeCloseTo(Math.cos(Number(lot?.content.match(/Lot (\d)/)?.[1]) * 0.1 + 2 - 0.1), 5);
  });

  it('works when the question has no keyword matches', async () => {
    const rows = await retrieve(versionA, 'zzzz qqqq', 0.1);
    expect(rows[0]?.section).toBe('description');
  });

  it('returns no rows for a version without chunks', async () => {
    expect(await retrieve(randomUUID(), 'anything', 0.1)).toEqual([]);
  });
});

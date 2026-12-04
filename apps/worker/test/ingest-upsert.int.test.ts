import { createWorkerClient, type WorkerClient } from '@noticelens/db';
import { createIsolatedDatabase, getTestInfra } from '@noticelens/db/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { contentHash } from '../src/ingest/canonical.js';
import { normalizeNotice } from '../src/ingest/normalize.js';
import { upsertNotice } from '../src/ingest/upsert.service.js';
import { loadVariedNotices, type RawNotice } from './ted-fixtures.js';

function prepare(raw: RawNotice) {
  const notice = normalizeNotice(raw);
  return { notice, contentHash: contentHash(notice), raw };
}

describe('FR-ING-02 upsertNotice', () => {
  let db: WorkerClient;
  let dropDatabase: () => Promise<void>;
  const [first, second] = loadVariedNotices() as [RawNotice, RawNotice];

  beforeAll(async () => {
    const database = await createIsolatedDatabase(getTestInfra());
    dropDatabase = database.drop;
    db = createWorkerClient(database.urlFor('app_worker'));
  });

  afterAll(async () => {
    await db.close();
    await dropDatabase();
  });

  const run = (raw: RawNotice) => db.transaction((tx) => upsertNotice(tx, prepare(raw)));
  const versionsOf = async (publicationNumber: string) =>
    db.db.tenderVersion.findMany({
      where: { tender: { tedPublicationNumber: publicationNumber } },
      orderBy: { createdAt: 'asc' },
    });

  it('creates a tender and a current version for a new publication number', async () => {
    const outcome = await run(first);

    const versions = await versionsOf(String(first['publication-number']));
    expect(outcome.kind).toBe('created');
    expect(versions).toHaveLength(1);
    expect(versions[0]).toMatchObject({ isCurrent: true, pipelineState: 'fetched' });
  });

  it('counts the same notice with the same hash as unchanged and adds nothing', async () => {
    const outcome = await run(first);

    expect(outcome.kind).toBe('unchanged');
    expect(await versionsOf(String(first['publication-number']))).toHaveLength(1);
    expect(
      await db.db.tender.count({
        where: { tedPublicationNumber: String(first['publication-number']) },
      }),
    ).toBe(1);
  });

  it('inserts a new version and flips is_current when the content changes', async () => {
    const changed = {
      ...first,
      'title-proc': { deu: 'Geaenderter Titel', fra: 'Titre modifie', eng: 'Changed title' },
    };

    const outcome = await run(changed);

    const versions = await versionsOf(String(first['publication-number']));
    expect(outcome.kind).toBe('versioned');
    expect(versions).toHaveLength(2);
    expect(versions.filter((version) => version.isCurrent)).toHaveLength(1);
    expect(versions.find((version) => version.isCurrent)?.id).toBe(outcome.versionId);
  });

  it('makes an older version current again when its content is republished', async () => {
    const outcome = await run(first);

    const versions = await versionsOf(String(first['publication-number']));
    expect(outcome.kind).toBe('versioned');
    expect(versions).toHaveLength(2);
    expect(versions.filter((version) => version.isCurrent)).toHaveLength(1);
    expect(versions.find((version) => version.isCurrent)?.id).toBe(outcome.versionId);
  });

  it('ignores an upsert that was fetched before the current version was stored', async () => {
    const base = loadVariedNotices()[3] as RawNotice;
    await run(base);
    const older = { ...base, 'title-proc': { eng: 'Stale title from an earlier fetch' } };
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000);

    const stale = await db.transaction((tx) =>
      upsertNotice(tx, { ...prepare(older), fetchedAt: hourAgo }),
    );
    const fresh = await db.transaction((tx) =>
      upsertNotice(tx, { ...prepare(older), fetchedAt: new Date(Date.now() + 1_000) }),
    );

    const versions = await versionsOf(String(base['publication-number']));
    expect(stale.kind).toBe('stale');
    expect(fresh.kind).toBe('versioned');
    expect(versions).toHaveLength(2);
    expect(versions.find((version) => version.isCurrent)?.id).toBe(fresh.versionId);
  });

  it('serializes concurrent upserts of the same notice into one version', async () => {
    const outcomes = await Promise.all([run(second), run(second), run(second)]);

    const kinds = outcomes.map((outcome) => outcome.kind).sort();
    expect(kinds).toEqual(['created', 'unchanged', 'unchanged']);
    expect(await versionsOf(String(second['publication-number']))).toHaveLength(1);
  });

  it('reuses one buyer for spelling variants of the same name', async () => {
    const base = loadVariedNotices()[2] as RawNotice;
    const country = (base['buyer-country'] as string[])[0] ?? '';
    const variantA = {
      ...base,
      'publication-number': '900001-2026',
      'buyer-name': { eng: ['Stadtwerke Beispiel'] },
      'buyer-country': [country],
    };
    const variantB = {
      ...base,
      'publication-number': '900002-2026',
      'buyer-name': { eng: ['stadtwerke  beispiel GmbH'] },
      'buyer-country': [country],
    };

    await run(variantA);
    await run(variantB);

    const buyers = await db.db.buyer.findMany({ where: { normalizedName: 'stadtwerke beispiel' } });
    expect(buyers).toHaveLength(1);
  });
});

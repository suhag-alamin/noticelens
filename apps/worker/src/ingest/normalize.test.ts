import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { canonicalJson, contentHash } from './canonical.js';
import { NormalizationError, normalizeNotice } from './normalize.js';

const FIXTURES = join(import.meta.dirname, '../../test/fixtures/ted');

function readJson(path: string): Record<string, unknown> {
  return JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
}

function variedFixtures(): Array<[string, Record<string, unknown>]> {
  const dir = join(FIXTURES, 'varied');
  return readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => [name.replace('.json', ''), readJson(join(dir, name))]);
}

function windowNotices(): Array<Record<string, unknown>> {
  const dir = join(FIXTURES, 'window');
  return readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .flatMap((name) => readJson(join(dir, name)).notices as Array<Record<string, unknown>>);
}

const BASE = {
  'publication-number': '123456-2026',
  'notice-type': 'cn-standard',
  'procedure-type': 'open',
  'official-language': ['DEU'],
  'title-proc': { deu: 'Titel' },
  'description-proc': { deu: 'Beschreibung' },
  'buyer-name': { deu: ['Stadt Wien'] },
  'buyer-country': ['AUT'],
  'buyer-city': { mul: ['Wien'] },
  'classification-cpv': ['72000000', '48000000', '72000000'],
  'place-of-performance': ['AT130', 'AUT'],
  'publication-date': '2026-11-30+01:00',
  links: { html: { ENG: 'https://ted.europa.eu/en/notice/-/detail/123456-2026' } },
};

describe('normalizeNotice', () => {
  it('maps the core fields', () => {
    const notice = normalizeNotice(BASE);

    expect(notice).toMatchObject({
      publicationNumber: '123456-2026',
      noticeType: 'cn-standard',
      procedureType: 'open',
      originalLanguage: 'de',
      titleOriginal: 'Titel',
      descriptionOriginal: 'Beschreibung',
      buyer: { name: 'Stadt Wien', country: 'AT', city: 'Wien' },
      country: 'AT',
      cpvCodes: ['48000000', '72000000'],
      nutsCodes: ['AT130'],
      publishedAt: '2026-11-29T23:00:00.000Z',
      tedUrl: 'https://ted.europa.eu/en/notice/-/detail/123456-2026',
    });
  });

  it('skips placeholder buyer names', () => {
    const notice = normalizeNotice({
      ...BASE,
      'buyer-name': { deu: ['..', 'ÖBB Business Competence Center GmbH'] },
    });

    expect(notice.buyer.name).toBe('ÖBB Business Competence Center GmbH');
  });

  it('prefers the original language title and falls back to the lot title', () => {
    const withoutProcTitle = {
      ...BASE,
      'title-proc': undefined,
      'title-lot': { deu: ['Lot Titel'] },
    };

    expect(normalizeNotice(withoutProcTitle).titleOriginal).toBe('Lot Titel');
  });

  it('falls back to the notice title when no other title exists', () => {
    const onlyNoticeTitle = {
      ...BASE,
      'title-proc': undefined,
      'notice-title': { deu: 'Deutschland – Titel', eng: 'Germany – Title' },
    };

    expect(normalizeNotice(onlyNoticeTitle).titleOriginal).toBe('Deutschland – Titel');
  });

  it('parses the procedure value and currency into cents', () => {
    const notice = normalizeNotice({
      ...BASE,
      'estimated-value-proc': '10713897.50',
      'estimated-value-cur-proc': 'EUR',
    });

    expect(notice.estimatedValueCents).toBe(1071389750);
    expect(notice.currency).toBe('EUR');
  });

  it('treats a zero value as unknown', () => {
    const notice = normalizeNotice({
      ...BASE,
      'estimated-value-proc': '0.00',
      'estimated-value-cur-proc': 'EUR',
    });

    expect(notice.estimatedValueCents).toBeNull();
    expect(notice.currency).toBeNull();
  });

  it('sums lot values when they share one currency and the procedure has none', () => {
    const notice = normalizeNotice({
      ...BASE,
      'identifier-lot': ['LOT-1', 'LOT-2'],
      'estimated-value-lot': ['100', '250.5'],
      'estimated-value-cur-lot': ['EUR', 'EUR'],
    });

    expect(notice.estimatedValueCents).toBe(35050);
    expect(notice.currency).toBe('EUR');
  });

  it('does not sum lot values across currencies', () => {
    const notice = normalizeNotice({
      ...BASE,
      'identifier-lot': ['LOT-1', 'LOT-2'],
      'estimated-value-lot': ['100', '250'],
      'estimated-value-cur-lot': ['EUR', 'GBP'],
    });

    expect(notice.estimatedValueCents).toBeNull();
  });

  it('builds lots aligned by index and ordered by id', () => {
    const notice = normalizeNotice({
      ...BASE,
      'identifier-lot': ['LOT-2', 'LOT-1'],
      'title-lot': { deu: ['Zwei', 'Eins'] },
      'description-lot': { deu: ['Beschreibung zwei', 'Beschreibung eins'] },
      'estimated-value-lot': ['20', '10'],
      'estimated-value-cur-lot': ['EUR', 'EUR'],
    });

    expect(notice.lots).toEqual([
      {
        id: 'LOT-1',
        title: 'Eins',
        description: 'Beschreibung eins',
        valueCents: 1000,
        currency: 'EUR',
      },
      {
        id: 'LOT-2',
        title: 'Zwei',
        description: 'Beschreibung zwei',
        valueCents: 2000,
        currency: 'EUR',
      },
    ]);
  });

  it('uses the latest lot deadline at the end of that day', () => {
    const notice = normalizeNotice({
      ...BASE,
      'deadline-receipt-tender-date-lot': ['2026-12-15+01:00', '2027-01-18+01:00'],
    });

    expect(notice.deadlineAt).toBe('2027-01-18T22:59:59.000Z');
  });

  it('separates NUTS codes from country codes and prefers the place country', () => {
    const notice = normalizeNotice({
      ...BASE,
      'buyer-country': ['AUT'],
      'place-of-performance': ['DEA11', 'DEU', 'DEA11'],
    });

    expect(notice.nutsCodes).toEqual(['DEA11']);
    expect(notice.country).toBe('DE');
  });

  it('falls back to the buyer country when there is no place of performance', () => {
    const notice = normalizeNotice({ ...BASE, 'place-of-performance': undefined });

    expect(notice.country).toBe('AT');
    expect(notice.nutsCodes).toEqual([]);
  });

  it('keeps only valid document urls without duplicates', () => {
    const notice = normalizeNotice({
      ...BASE,
      'document-url-lot': [
        'https://example.org/a',
        'javascript:alert(1)',
        'https://example.org/a',
        'nope',
      ],
    });

    expect(notice.documentUrls).toEqual(['https://example.org/a']);
  });

  it('decodes html escaped ampersands in document urls', () => {
    const notice = normalizeNotice({
      ...BASE,
      'document-url-lot': ['https://example.org/x?a=1&amp;b=2'],
    });

    expect(notice.documentUrls).toEqual(['https://example.org/x?a=1&b=2']);
  });

  it('falls back to a canonical ted url when links are missing', () => {
    const notice = normalizeNotice({ ...BASE, links: undefined });

    expect(notice.tedUrl).toBe('https://ted.europa.eu/en/notice/-/detail/123456-2026');
  });

  it('handles a notice with only the required fields', () => {
    const notice = normalizeNotice({
      'publication-number': '1-2026',
      'title-proc': { eng: 'T' },
      'buyer-name': { eng: ['B'] },
      'buyer-country': ['IRL'],
      'publication-date': '2026-12-01Z',
    });

    expect(notice).toMatchObject({
      noticeType: null,
      procedureType: null,
      originalLanguage: null,
      descriptionOriginal: null,
      cpvCodes: [],
      lots: [],
      deadlineAt: null,
      publishedAt: '2026-12-01T00:00:00.000Z',
    });
  });

  it.each([
    ['missing publication number', { ...BASE, 'publication-number': undefined }],
    ['missing title', { ...BASE, 'title-proc': undefined }],
    ['missing buyer name', { ...BASE, 'buyer-name': undefined }],
    ['unknown buyer country', { ...BASE, 'buyer-country': ['ZZZ'] }],
    ['bad publication date', { ...BASE, 'publication-date': 'yesterday' }],
  ])('throws NormalizationError for %s', (_label, raw) => {
    expect(() => normalizeNotice(raw)).toThrow(NormalizationError);
  });

  it('exposes the publication number on the error when it is known', () => {
    try {
      normalizeNotice({ ...BASE, 'title-proc': undefined });
      throw new Error('expected failure');
    } catch (error) {
      expect(error).toBeInstanceOf(NormalizationError);
      expect((error as NormalizationError).publicationNumber).toBe('123456-2026');
    }
  });
});

describe('canonicalJson and contentHash', () => {
  it('sorts keys recursively', () => {
    expect(canonicalJson({ b: 1, a: { d: [2, { z: 1, y: 2 }], c: null } })).toBe(
      '{"a":{"c":null,"d":[2,{"y":2,"z":1}]},"b":1}',
    );
  });

  it('is stable for the same notice and changes with content', () => {
    const first = normalizeNotice(BASE);
    const again = normalizeNotice({ ...BASE });
    const changed = normalizeNotice({ ...BASE, 'title-proc': { deu: 'Anderer Titel' } });

    expect(contentHash(first)).toBe(contentHash(again));
    expect(contentHash(first)).not.toBe(contentHash(changed));
    expect(contentHash(first)).toMatch(/^[a-f0-9]{64}$/);
  });

  it('ignores the order of cpv codes in the raw notice', () => {
    const a = normalizeNotice({ ...BASE, 'classification-cpv': ['72000000', '48000000'] });
    const b = normalizeNotice({ ...BASE, 'classification-cpv': ['48000000', '72000000'] });

    expect(contentHash(a)).toBe(contentHash(b));
  });
});

describe('recorded TED fixtures', () => {
  const varied = variedFixtures();

  it('covers 20 notices in at least 5 languages and several notice types', () => {
    const notices = varied.map(([, raw]) => normalizeNotice(raw));

    expect(varied).toHaveLength(20);
    expect(new Set(notices.map((notice) => notice.originalLanguage)).size).toBeGreaterThanOrEqual(
      5,
    );
    expect(new Set(notices.map((notice) => notice.noticeType)).size).toBeGreaterThanOrEqual(3);
  });

  it.each(varied)('normalizes %s to a stable snapshot', (_name, raw) => {
    const notice = normalizeNotice(raw);

    expect({ notice, hash: contentHash(notice) }).toMatchSnapshot();
  });

  it('normalizes every recorded window notice', () => {
    const notices = windowNotices();

    expect(notices.length).toBeGreaterThan(0);
    for (const raw of notices) expect(() => normalizeNotice(raw)).not.toThrow();
  });
});

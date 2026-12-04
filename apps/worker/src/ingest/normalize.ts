import {
  normalizedNoticeSchema,
  type NormalizedLot,
  type NormalizedNotice,
} from '@noticelens/shared';
import { countryAlpha3ToAlpha2, languageAlpha3ToAlpha2 } from './countries.js';

export class NormalizationError extends Error {
  readonly publicationNumber: string | null;

  constructor(message: string, publicationNumber: string | null) {
    super(message);
    this.name = 'NormalizationError';
    this.publicationNumber = publicationNumber;
  }
}

type Raw = Record<string, unknown>;

const TED_NOTICE_URL = 'https://ted.europa.eu/en/notice/-/detail/';
const PREFERRED_LINK_LANGUAGE = 'ENG';
const NUTS_PATTERN = /^[A-Z]{2}[A-Z0-9]{0,3}$/;
const AMOUNT_PATTERN = /^\d+(\.\d+)?$/;
const DATE_PATTERN = /^(\d{4}-\d{2}-\d{2})(Z|[+-]\d{2}:\d{2})?$/;
const MEANINGFUL_TEXT = /[\p{L}\p{N}]/u;
const CENTS_PER_UNIT = 100;

function isRecord(value: unknown): value is Raw {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return MEANINGFUL_TEXT.test(trimmed) ? trimmed : null;
}

function textList(value: unknown): string[] {
  const items = Array.isArray(value) ? value : [value];
  return items.map(text).filter((item): item is string => item !== null);
}

function localizedStrings(value: unknown, language: string | null): string[] {
  if (!isRecord(value)) return [];
  const preferred = language ? textList(value[language]) : [];
  const others = Object.entries(value)
    .filter(([key]) => key !== language)
    .flatMap(([, entry]) => textList(entry));
  return [...preferred, ...others];
}

function localizedArray(value: unknown, language: string | null): unknown[] {
  if (!isRecord(value)) return [];
  const direct = language ? value[language] : undefined;
  const chosen = direct ?? Object.values(value)[0];
  return Array.isArray(chosen) ? chosen : chosen === undefined ? [] : [chosen];
}

function unique<T>(items: readonly T[]): T[] {
  return [...new Set(items)];
}

function sortedUnique(items: readonly string[]): string[] {
  return unique(items).sort();
}

function parseDay(value: unknown, edge: 'start' | 'end'): string | null {
  const match = typeof value === 'string' ? DATE_PATTERN.exec(value.trim()) : null;
  if (!match) return null;
  const offset = match[2] ?? 'Z';
  const time = edge === 'start' ? '00:00:00' : '23:59:59';
  const date = new Date(`${match[1]}T${time}${offset}`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function parseCents(value: unknown): number | null {
  if (typeof value !== 'string' || !AMOUNT_PATTERN.test(value.trim())) return null;
  const cents = Math.round(Number(value) * CENTS_PER_UNIT);
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

function parseCurrency(value: unknown): string | null {
  return typeof value === 'string' && /^[A-Z]{3}$/.test(value) ? value : null;
}

function parseHttpUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value.trim().replaceAll('&amp;', '&'));
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

function placeCodes(raw: Raw): { nuts: string[]; country: string | null } {
  const codes = textList(raw['place-of-performance']).map((code) => code.toUpperCase());
  const countries = codes
    .map(countryAlpha3ToAlpha2)
    .filter((code): code is string => code !== null);
  const nuts = codes.filter(
    (code) => countryAlpha3ToAlpha2(code) === null && NUTS_PATTERN.test(code),
  );
  return { nuts: sortedUnique(nuts), country: countries[0] ?? null };
}

function buildLots(raw: Raw, language: string | null): NormalizedLot[] {
  const ids = textList(raw['identifier-lot']);
  const titles = localizedArray(raw['title-lot'], language);
  const descriptions = localizedArray(raw['description-lot'], language);
  const values = Array.isArray(raw['estimated-value-lot']) ? raw['estimated-value-lot'] : [];
  const currencies = Array.isArray(raw['estimated-value-cur-lot'])
    ? raw['estimated-value-cur-lot']
    : [];
  const seen = new Set<string>();
  const lots: NormalizedLot[] = [];
  ids.forEach((id, index) => {
    if (seen.has(id)) return;
    seen.add(id);
    const valueCents = parseCents(values[index]);
    lots.push({
      id,
      title: text(titles[index]),
      description: text(descriptions[index]),
      valueCents,
      currency: valueCents === null ? null : parseCurrency(currencies[index]),
    });
  });
  return lots.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function totalValue(
  raw: Raw,
  lots: readonly NormalizedLot[],
): { cents: number | null; currency: string | null } {
  const procedureCents = parseCents(raw['estimated-value-proc']);
  const procedureCurrency = parseCurrency(raw['estimated-value-cur-proc']);
  if (procedureCents !== null && procedureCurrency !== null)
    return { cents: procedureCents, currency: procedureCurrency };
  const valued = lots.filter((lot) => lot.valueCents !== null && lot.currency !== null);
  const currencies = unique(valued.map((lot) => lot.currency));
  const [currency] = currencies;
  if (valued.length === 0 || currencies.length !== 1 || !currency)
    return { cents: null, currency: null };
  const sum = valued.reduce((total, lot) => total + (lot.valueCents ?? 0), 0);
  return Number.isSafeInteger(sum) ? { cents: sum, currency } : { cents: null, currency: null };
}

function latestDeadline(raw: Raw): string | null {
  const days = (
    Array.isArray(raw['deadline-receipt-tender-date-lot'])
      ? raw['deadline-receipt-tender-date-lot']
      : []
  )
    .map((value) => parseDay(value, 'end'))
    .filter((value): value is string => value !== null)
    .sort();
  return days.at(-1) ?? null;
}

function tedUrl(raw: Raw, publicationNumber: string, languageKey: string | null): string {
  const html = isRecord(raw['links']) && isRecord(raw['links']['html']) ? raw['links']['html'] : {};
  const candidates = [
    html[PREFERRED_LINK_LANGUAGE],
    languageKey ? html[languageKey.toUpperCase()] : undefined,
    ...Object.values(html),
  ];
  for (const candidate of candidates) {
    const url = parseHttpUrl(candidate);
    if (url) return url;
  }
  return `${TED_NOTICE_URL}${publicationNumber}`;
}

function firstMapEntry(value: unknown, language: string | null): string | null {
  return localizedStrings(value, language)[0] ?? null;
}

export function normalizeNotice(raw: Raw): NormalizedNotice {
  const publicationNumber = text(raw['publication-number']);
  const languageKey = textList(raw['official-language'])[0]?.toLowerCase() ?? null;
  const lots = buildLots(raw, languageKey);
  const value = totalValue(raw, lots);
  const place = placeCodes(raw);
  const buyerCountry = countryAlpha3ToAlpha2(textList(raw['buyer-country'])[0] ?? '');
  const title =
    firstMapEntry(raw['title-proc'], languageKey) ??
    firstMapEntry(raw['title-lot'], languageKey) ??
    firstMapEntry(raw['notice-title'], languageKey);

  const candidate = {
    publicationNumber,
    noticeType: text(raw['notice-type']),
    procedureType: text(raw['procedure-type']),
    originalLanguage: languageKey ? languageAlpha3ToAlpha2(languageKey) : null,
    titleOriginal: title,
    descriptionOriginal:
      firstMapEntry(raw['description-proc'], languageKey) ??
      firstMapEntry(raw['description-lot'], languageKey),
    buyer: {
      name: firstMapEntry(raw['buyer-name'], languageKey),
      country: buyerCountry,
      city: firstMapEntry(raw['buyer-city'], languageKey),
    },
    country: place.country ?? buyerCountry,
    cpvCodes: sortedUnique(textList(raw['classification-cpv'])),
    nutsCodes: place.nuts,
    estimatedValueCents: value.cents,
    currency: value.currency,
    publishedAt: parseDay(raw['publication-date'], 'start'),
    deadlineAt: latestDeadline(raw),
    lots,
    tedUrl: publicationNumber ? tedUrl(raw, publicationNumber, languageKey) : null,
    documentUrls: unique(
      (Array.isArray(raw['document-url-lot']) ? raw['document-url-lot'] : [])
        .map(parseHttpUrl)
        .filter((url): url is string => url !== null),
    ),
  };

  const parsed = normalizedNoticeSchema.safeParse(candidate);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => issue.path.join('.') || '(root)')
      .join(', ');
    throw new NormalizationError(`Invalid notice fields: ${problems}`, publicationNumber);
  }
  return parsed.data;
}

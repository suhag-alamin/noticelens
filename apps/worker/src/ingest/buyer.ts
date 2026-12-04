import { Prisma, type TenantTx } from '@noticelens/db';
import type { NormalizedNotice } from '@noticelens/shared';

const LEGAL_SUFFIXES = new Set([
  'gmbh',
  'mbh',
  'ag',
  'kg',
  'ohg',
  'ev',
  'eg',
  'ug',
  'bv',
  'nv',
  'sa',
  'sas',
  'sarl',
  'srl',
  'spa',
  'ltd',
  'llc',
  'plc',
  'oy',
  'oyj',
  'ab',
  'as',
  'aps',
  'co',
  'cie',
  'inc',
]);
const POLISH_LLC = /\bsp\.?\s*z\.?\s*o\.?\s*o\.?/g;
const COMBINING_MARKS = /\p{M}/gu;
const NON_ALPHANUMERIC = /[^\p{L}\p{N}]+/gu;

function collapse(value: string): string {
  return value.replace(NON_ALPHANUMERIC, ' ').trim();
}

export function normalizeBuyerName(name: string): string {
  const base = name
    .normalize('NFKD')
    .replace(COMBINING_MARKS, '')
    .toLowerCase()
    .replace(POLISH_LLC, ' ');
  const undotted = base.replace(/(?<=\b[a-z])\.(?=[a-z]\b)/g, '');
  const tokens = collapse(undotted).split(' ').filter(Boolean);
  const kept = [...tokens];
  while (kept.length > 1 && LEGAL_SUFFIXES.has(kept[kept.length - 1] ?? '')) kept.pop();
  return kept.join(' ');
}

export async function upsertBuyer(tx: TenantTx, buyer: NormalizedNotice['buyer']): Promise<string> {
  const normalizedName = normalizeBuyerName(buyer.name);
  const inserted = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    insert into buyers (country, name, normalized_name, city)
    values (${buyer.country}, ${buyer.name}, ${normalizedName}, ${buyer.city})
    on conflict (country, normalized_name) do nothing
    returning id
  `);
  if (inserted[0]) return inserted[0].id;
  const existing = await tx.buyer.findUnique({
    where: { country_normalizedName: { country: buyer.country, normalizedName } },
    select: { id: true },
  });
  if (!existing) throw new Error('buyer vanished after a conflicting insert');
  return existing.id;
}

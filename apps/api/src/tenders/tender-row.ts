import { Prisma } from '@noticelens/db';

export interface TenderRow {
  tenderId: string;
  tedPublicationNumber: string;
  titleOriginal: string;
  titleEn: string | null;
  originalLanguage: string | null;
  cpvCodes: string[];
  valueCents: number | null;
  currency: string | null;
  procedureType: string | null;
  lots: unknown;
  publishedAt: Date;
  deadlineAt: Date | null;
  tedUrl: string;
  summary: unknown;
  buyerName: string | null;
  buyerCountry: string | null;
  buyerCity: string | null;
}

export const TENDER_COLUMNS = Prisma.sql`
  t.id as "tenderId", t.ted_publication_number as "tedPublicationNumber",
  v.title_original as "titleOriginal", v.title_en as "titleEn", v.original_language as "originalLanguage",
  v.cpv_codes as "cpvCodes", v.estimated_value_cents::float8 as "valueCents", v.currency,
  v.procedure_type as "procedureType", v.lots, v.published_at as "publishedAt",
  v.deadline_at as "deadlineAt", v.ted_url as "tedUrl", v.summary,
  b.name as "buyerName", b.country as "buyerCountry", b.city as "buyerCity"`;

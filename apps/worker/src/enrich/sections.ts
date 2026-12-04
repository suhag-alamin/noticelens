import { normalizedLotSchema } from '@noticelens/shared';
import { z } from 'zod';
import { buildDocument, type NoticeDocument, type SectionInput } from './chunker';
import type { VersionRecord } from './version-record';

type SectionSource = Pick<
  VersionRecord,
  'titleOriginal' | 'descriptionOriginal' | 'titleEn' | 'descriptionEn' | 'lots'
>;

const lotsSchema = z.array(normalizedLotSchema);

function lotsText(lots: unknown): string {
  const parsed = lotsSchema.safeParse(lots);
  if (!parsed.success) return '';
  return parsed.data
    .map((lot) => [lot.title, lot.description].filter(Boolean).join('\n'))
    .filter((text) => text.length > 0)
    .join('\n\n');
}

export function versionSections(version: SectionSource): SectionInput[] {
  return [
    { section: 'title', text: version.titleEn ?? version.titleOriginal },
    { section: 'description', text: version.descriptionEn ?? version.descriptionOriginal ?? '' },
    { section: 'lots', text: lotsText(version.lots) },
  ];
}

export function versionDocument(version: SectionSource): NoticeDocument {
  return buildDocument(versionSections(version));
}

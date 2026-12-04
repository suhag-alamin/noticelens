import type { WorkerClient } from '@noticelens/db';
import { UnrecoverableError } from 'bullmq';
import type { PipelineState } from '@noticelens/shared';

export interface VersionRecord {
  id: string;
  publicationNumber: string;
  pipelineState: PipelineState;
  originalLanguage: string | null;
  titleOriginal: string;
  descriptionOriginal: string | null;
  titleEn: string | null;
  descriptionEn: string | null;
  lots: unknown;
  hasSummary: boolean;
  hasRequirements: boolean;
}

export async function loadVersion(
  db: Pick<WorkerClient, 'db'>,
  tenderVersionId: string,
): Promise<VersionRecord> {
  const row = await db.db.tenderVersion.findUnique({
    where: { id: tenderVersionId },
    select: {
      id: true,
      pipelineState: true,
      originalLanguage: true,
      titleOriginal: true,
      descriptionOriginal: true,
      titleEn: true,
      descriptionEn: true,
      lots: true,
      summary: true,
      requirements: true,
      tender: { select: { tedPublicationNumber: true } },
    },
  });
  if (!row) throw new UnrecoverableError(`tender version ${tenderVersionId} not found`);
  const { summary, requirements, tender, ...rest } = row;
  return {
    ...rest,
    publicationNumber: tender.tedPublicationNumber,
    hasSummary: summary !== null,
    hasRequirements: requirements !== null,
  };
}

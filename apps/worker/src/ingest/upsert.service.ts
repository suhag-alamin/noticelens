import { Prisma, type TenantTx } from '@noticelens/db';
import type { NormalizedNotice } from '@noticelens/shared';
import { ENRICH_JOB_DETECT_TRANSLATE, detectTranslateJobKey } from '@noticelens/shared';
import { upsertBuyer } from './buyer.js';
import { enqueueOutbox } from './outbox.js';

export type UpsertKind = 'created' | 'versioned' | 'unchanged' | 'stale';

export interface UpsertOutcome {
  kind: UpsertKind;
  tenderId: string;
  versionId: string;
}

export interface UpsertInput {
  notice: NormalizedNotice;
  contentHash: string;
  raw: Record<string, unknown>;
  fetchedAt?: Date;
  enqueueEnrichment?: boolean;
}

export async function upsertNotice(tx: TenantTx, input: UpsertInput): Promise<UpsertOutcome> {
  const outcome = await applyUpsert(tx, input);
  if (input.enqueueEnrichment && (outcome.kind === 'created' || outcome.kind === 'versioned')) {
    await enqueueOutbox(tx, [
      {
        queue: 'enrich',
        jobName: ENRICH_JOB_DETECT_TRANSLATE,
        payload: {
          jobKey: detectTranslateJobKey(outcome.versionId),
          tenderVersionId: outcome.versionId,
        },
      },
    ]);
  }
  return outcome;
}

async function applyUpsert(tx: TenantTx, input: UpsertInput): Promise<UpsertOutcome> {
  const { notice, contentHash, raw, fetchedAt } = input;
  const buyerId = await upsertBuyer(tx, notice.buyer);
  const tender = await tx.tender.upsert({
    where: { tedPublicationNumber: notice.publicationNumber },
    create: { tedPublicationNumber: notice.publicationNumber, buyerId },
    update: {},
    select: { id: true },
  });
  await tx.$queryRaw(Prisma.sql`select id from tenders where id = ${tender.id}::uuid for update`);

  const current = await tx.tenderVersion.findFirst({
    where: { tenderId: tender.id, isCurrent: true },
    select: { id: true, contentHash: true, createdAt: true },
  });
  if (current?.contentHash === contentHash) {
    return { kind: 'unchanged', tenderId: tender.id, versionId: current.id };
  }
  if (current && fetchedAt && fetchedAt < current.createdAt) {
    return { kind: 'stale', tenderId: tender.id, versionId: current.id };
  }
  await tx.tender.update({ where: { id: tender.id }, data: { buyerId } });

  const existing = await tx.tenderVersion.findUnique({
    where: { tenderId_contentHash: { tenderId: tender.id, contentHash } },
    select: { id: true },
  });
  const hadVersions =
    current !== null ||
    existing !== null ||
    (await tx.tenderVersion.count({ where: { tenderId: tender.id } })) > 0;
  await tx.tenderVersion.updateMany({
    where: { tenderId: tender.id, isCurrent: true },
    data: { isCurrent: false },
  });

  if (existing) {
    await tx.tenderVersion.update({ where: { id: existing.id }, data: { isCurrent: true } });
    return { kind: 'versioned', tenderId: tender.id, versionId: existing.id };
  }

  const version = await tx.tenderVersion.create({
    data: {
      tenderId: tender.id,
      contentHash,
      isCurrent: true,
      raw: raw as Prisma.InputJsonObject,
      noticeType: notice.noticeType,
      procedureType: notice.procedureType,
      originalLanguage: notice.originalLanguage,
      titleOriginal: notice.titleOriginal,
      descriptionOriginal: notice.descriptionOriginal,
      cpvCodes: notice.cpvCodes,
      nutsCodes: notice.nutsCodes,
      country: notice.country,
      estimatedValueCents:
        notice.estimatedValueCents === null ? null : BigInt(notice.estimatedValueCents),
      currency: notice.currency,
      publishedAt: new Date(notice.publishedAt),
      deadlineAt: notice.deadlineAt === null ? null : new Date(notice.deadlineAt),
      lots: notice.lots as unknown as Prisma.InputJsonArray,
      tedUrl: notice.tedUrl,
      documentUrls: notice.documentUrls,
    },
    select: { id: true },
  });
  return {
    kind: hadVersions ? 'versioned' : 'created',
    tenderId: tender.id,
    versionId: version.id,
  };
}

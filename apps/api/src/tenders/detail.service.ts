import { Inject, Injectable } from '@nestjs/common';
import { Prisma, setSearchTuning, type TenantTx } from '@noticelens/db';
import {
  BID_ASSIST_PROMPT_VERSION,
  CHECKLIST_PROMPT_VERSION,
  ENRICH_JOB_SUMMARIZE_EXTRACT,
  MATCH_CONFIG,
  SIMILAR_TENDER_COUNT,
  TENDER_JOB_BID_ASSIST,
  TENDER_JOB_CHECKLIST,
  TENDER_WAITERS_TTL_SECONDS,
  bidAssistJobKey,
  checklistJobKey,
  storedBidAssistSchema,
  storedChecklistSchema,
  storedFeaturesSchema,
  storedJudgeSchema,
  summarizeJobKey,
  tenderRequirementSchema,
  tenderSummaryOutputSchema,
  tenderWaitersKey,
  type BidAssistResultDto,
  type DetailChecklistStatus,
  type DetailPipelineDto,
  type MatchStatus,
  type SimilarTenderDto,
  type StoredBidAssist,
  type StoredChecklist,
  type TenderAiKind,
  type TenderAiPayload,
  type TenderDetailDto,
  type TenderRequirement,
} from '@noticelens/shared';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import { EntitlementService } from '../billing/entitlement.service';
import { requireWorkspaceContext } from '../common/workspace-context';
import type { Env } from '../config/env';
import { ApiError } from '../errors/api-error';
import { ENV, REDIS, TENDER_AI_QUEUE } from '../tokens';
import { TenantPrismaService } from '../workspaces/tenant-prisma.service';
import {
  toBidAssistResult,
  toDetailPassages,
  toDetailRequirements,
  toReasons,
  type ChunkRow,
} from './detail-mapper';
import { toBreakdown, toTenderDto } from './feed-mapper';
import { similarTendersQuery, type SimilarRow } from './similar-sql';
import type { TenderAiQueueProducer } from './tender-ai-queue.producer';
import { TENDER_COLUMNS, type TenderRow } from './tender-row';

const SUMMARIZABLE_STATES: ReadonlySet<string> = new Set(['embedded', 'summarized', 'matched']);
const BID_ASSIST_LOCK_SECONDS = 30;
const requirementsSchema = z.array(tenderRequirementSchema);

interface DetailRow extends TenderRow {
  versionId: string;
  descriptionEn: string | null;
  descriptionOriginal: string | null;
  requirements: unknown;
  pipelineState: string;
}

interface Loaded {
  row: DetailRow;
  chunks: ChunkRow[];
  profileVersionId: string | null;
  match: { id: string; status: string; finalScore: number; features: unknown; judge: unknown } | null;
  checklist: StoredChecklist | null;
  bidAssist: StoredBidAssist | null;
  pipeline: DetailPipelineDto | null;
}

export type BidAssistRequestResult =
  | { status: 'ready'; result: BidAssistResultDto }
  | { status: 'queued'; jobId: string };

@Injectable()
export class TenderDetailService {
  constructor(
    @Inject(TenantPrismaService) private readonly tenantPrisma: TenantPrismaService,
    @Inject(TENDER_AI_QUEUE) private readonly queue: TenderAiQueueProducer,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(ENV) private readonly env: Env,
    @Inject(EntitlementService) private readonly entitlements: EntitlementService,
  ) {}

  async detail(tenderId: string, profileId: string | undefined): Promise<TenderDetailDto> {
    const loaded = await this.tenantPrisma.run((tx) => this.load(tx, tenderId, profileId));
    const requirements = this.parseRequirements(loaded.row.requirements);
    const summary = tenderSummaryOutputSchema.safeParse(loaded.row.summary);

    if (!summary.success) await this.requestSummary(loaded.row);
    const checklistStatus = await this.ensureChecklist(loaded, requirements);
    const bidKey = loaded.profileVersionId
      ? bidAssistJobKey(loaded.profileVersionId, loaded.row.versionId)
      : null;

    return {
      tender: toTenderDto(loaded.row),
      textEn: loaded.row.descriptionEn,
      textOriginal: loaded.row.descriptionOriginal,
      keyDates: summary.success ? summary.data.keyDates : [],
      eligibility: summary.success ? summary.data.eligibility : [],
      passages: toDetailPassages(loaded.chunks),
      requirements: toDetailRequirements(requirements ?? [], loaded.checklist, loaded.chunks),
      checklistStatus,
      match: this.toMatch(loaded, profileId),
      bidAssist: loaded.bidAssist ? toBidAssistResult(loaded.bidAssist, loaded.chunks) : null,
      bidAssistPending: bidKey !== null && !loaded.bidAssist && (await this.queue.isInFlight(bidKey)),
      pipeline: loaded.pipeline,
    };
  }

  async similar(tenderId: string): Promise<SimilarTenderDto[]> {
    const rows = await this.tenantPrisma.run(async (tx) => {
      const version = await tx.tenderVersion.findFirst({
        where: { tenderId, isCurrent: true },
        select: { id: true },
      });
      if (!version) throw new ApiError('NOT_FOUND', 'Tender not found.');
      await setSearchTuning(tx, { efSearch: MATCH_CONFIG.efSearch });
      return tx.$queryRaw<SimilarRow[]>(similarTendersQuery(tenderId, version.id, SIMILAR_TENDER_COUNT));
    });
    return rows.map((row) => ({ tender: toTenderDto(row), similarity: row.similarity }));
  }

  async requestBidAssist(tenderId: string, profileId: string): Promise<BidAssistRequestResult> {
    const { workspaceId, userId } = requireWorkspaceContext();
    const loaded = await this.tenantPrisma.run((tx) => this.load(tx, tenderId, profileId));
    if (!loaded.profileVersionId) throw new ApiError('NOT_FOUND', 'Profile not found.');
    if (loaded.bidAssist) {
      return { status: 'ready', result: toBidAssistResult(loaded.bidAssist, loaded.chunks) };
    }
    const jobKey = bidAssistJobKey(loaded.profileVersionId, loaded.row.versionId);
    if (await this.queue.isInFlight(jobKey)) return { status: 'queued', jobId: jobKey };

    const lock = await this.redis.set(
      `${this.env.QUEUE_PREFIX}:bid-assist-lock:${jobKey}`,
      '1',
      'EX',
      BID_ASSIST_LOCK_SECONDS,
      'NX',
    );
    if (lock === null) return { status: 'queued', jobId: jobKey };

    await this.entitlements.check({ workspaceId, userId }, 'bid_assist');
    await this.queue.enqueue(TENDER_JOB_BID_ASSIST, {
      jobKey,
      workspaceId,
      userId,
      profileVersionId: loaded.profileVersionId,
      tenderVersionId: loaded.row.versionId,
    });
    return { status: 'queued', jobId: jobKey };
  }

  private async load(tx: TenantTx, tenderId: string, profileId: string | undefined): Promise<Loaded> {
    const rows = await tx.$queryRaw<DetailRow[]>(Prisma.sql`
      select ${TENDER_COLUMNS}, v.id as "versionId", v.description_en as "descriptionEn",
        v.description_original as "descriptionOriginal", v.requirements,
        v.pipeline_state::text as "pipelineState"
      from tenders t
      join tender_versions v on v.tender_id = t.id and v.is_current
      left join buyers b on b.id = t.buyer_id
      where t.id = ${tenderId}::uuid`);
    const row = rows[0];
    if (!row) throw new ApiError('NOT_FOUND', 'Tender not found.');

    const chunks = await tx.tenderChunk.findMany({
      where: { tenderVersionId: row.versionId },
      orderBy: { ord: 'asc' },
      select: { id: true, section: true, content: true },
    });
    const profileVersionId = profileId ? await this.currentVersionId(tx, profileId) : null;
    const match = profileVersionId
      ? await tx.match.findFirst({
          where: { profileVersionId, tenderVersionId: row.versionId },
          select: { id: true, status: true, finalScore: true, features: true, judge: true },
        })
      : null;
    return {
      row,
      chunks,
      profileVersionId,
      match: match ? { ...match, finalScore: Number(match.finalScore) } : null,
      checklist: profileVersionId
        ? await this.storedResult(tx, 'checklist', profileVersionId, row.versionId, storedChecklistSchema, CHECKLIST_PROMPT_VERSION)
        : null,
      bidAssist: profileVersionId
        ? await this.storedResult(tx, 'bid_assist', profileVersionId, row.versionId, storedBidAssistSchema, BID_ASSIST_PROMPT_VERSION)
        : null,
      pipeline: await this.pipelineFor(tx, tenderId, chunks),
    };
  }

  private async currentVersionId(tx: TenantTx, profileId: string): Promise<string> {
    const profile = await tx.companyProfile.findFirst({
      where: { id: profileId, active: true },
      select: { currentVersionId: true },
    });
    if (!profile?.currentVersionId) throw new ApiError('NOT_FOUND', 'Profile not found.');
    return profile.currentVersionId;
  }

  private async storedResult<T>(
    tx: TenantTx,
    kind: TenderAiKind,
    profileVersionId: string,
    tenderVersionId: string,
    schema: z.ZodType<T>,
    promptVersion: string,
  ): Promise<T | null> {
    const rows = await tx.$queryRaw<Array<{ result: unknown }>>`
      select result from tender_ai_results
      where kind = ${kind} and profile_version_id = ${profileVersionId}::uuid
        and tender_version_id = ${tenderVersionId}::uuid and prompt_version = ${promptVersion}`;
    const parsed = schema.safeParse(rows[0]?.result);
    return parsed.success ? parsed.data : null;
  }

  private async pipelineFor(
    tx: TenantTx,
    tenderId: string,
    chunks: readonly ChunkRow[],
  ): Promise<DetailPipelineDto | null> {
    const item = await tx.pipelineItem.findFirst({
      where: { tenderId },
      select: {
        id: true,
        stage: true,
        bidDecision: {
          select: { decision: true, reason: true, decidedAt: true, aiRecommendation: true },
        },
      },
    });
    if (!item) return null;
    const recommendation = storedBidAssistSchema.safeParse(item.bidDecision?.aiRecommendation);
    return {
      itemId: item.id,
      stage: item.stage,
      decision: item.bidDecision?.decision ?? null,
      decisionReason: item.bidDecision?.reason ?? '',
      decidedAt: item.bidDecision?.decidedAt?.toISOString() ?? null,
      aiRecommendation: recommendation.success ? toBidAssistResult(recommendation.data, chunks) : null,
    };
  }

  private parseRequirements(value: unknown): TenderRequirement[] | null {
    if (value === null || value === undefined) return null;
    const parsed = requirementsSchema.safeParse(value);
    return parsed.success ? parsed.data : null;
  }

  private toMatch(loaded: Loaded, profileId: string | undefined): TenderDetailDto['match'] {
    if (!loaded.match || !profileId) return null;
    const judge = storedJudgeSchema.safeParse(loaded.match.judge);
    const features = storedFeaturesSchema.safeParse(loaded.match.features);
    return {
      id: loaded.match.id,
      tenderId: loaded.row.tenderId,
      profileId,
      score: Math.round(loaded.match.finalScore),
      breakdown: toBreakdown(features.success ? features.data : null),
      reasons: toReasons(judge.success ? judge.data : null, loaded.chunks),
      aiChecked: judge.success,
      status: loaded.match.status as MatchStatus,
    };
  }

  private async requestSummary(row: DetailRow): Promise<void> {
    if (!SUMMARIZABLE_STATES.has(row.pipelineState)) return;
    const { workspaceId } = requireWorkspaceContext();
    const jobKey = summarizeJobKey(row.versionId);
    const waiters = tenderWaitersKey(this.env.QUEUE_PREFIX, row.versionId);
    await this.redis.multi().sadd(waiters, workspaceId).expire(waiters, TENDER_WAITERS_TTL_SECONDS).exec();
    const payload = { jobKey, tenderVersionId: row.versionId };
    await this.tenantPrisma.run((tx) =>
      tx.$executeRaw(Prisma.sql`
        insert into outbox (queue, job_name, job_key, payload)
        values ('enrich', ${ENRICH_JOB_SUMMARIZE_EXTRACT}, ${jobKey}, ${JSON.stringify(payload)}::jsonb)
        on conflict do nothing`),
    );
  }

  private async ensureChecklist(
    loaded: Loaded,
    requirements: TenderRequirement[] | null,
  ): Promise<DetailChecklistStatus> {
    if (loaded.checklist) return 'ready';
    if (!loaded.profileVersionId || requirements === null) return 'none';
    const { workspaceId, userId } = requireWorkspaceContext();
    const payload: TenderAiPayload = {
      jobKey: checklistJobKey(loaded.profileVersionId, loaded.row.versionId),
      workspaceId,
      userId,
      profileVersionId: loaded.profileVersionId,
      tenderVersionId: loaded.row.versionId,
    };
    await this.queue.enqueue(TENDER_JOB_CHECKLIST, payload);
    return 'pending';
  }
}

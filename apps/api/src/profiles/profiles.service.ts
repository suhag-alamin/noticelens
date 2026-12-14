import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { Prisma, type TenantTx } from '@noticelens/db';
import {
  AUDIT_ACTIONS,
  PROFILE_EMBED_JOB,
  profileEmbedJobKey,
  profileExtractJobKey,
  type CompanyProfileDto,
  type CreateProfileInput,
  type ExtractRequest,
  type JobStatusDto,
  type Page,
  type UpdateProfileInput,
} from '@noticelens/shared';
import type { AuditService } from '../auth/audit.service';
import type { IpRateLimiter } from '../auth/ip-rate-limiter';
import { requireWorkspaceContext, type WorkspaceContext } from '../common/workspace-context';
import { uuidv7 } from '../common/uuid';
import type { Env } from '../config/env';
import { ApiError } from '../errors/api-error';
import { AUDIT_SERVICE, ENV, IP_RATE_LIMITER, PROFILE_QUEUE } from '../tokens';
import { TenantPrismaService } from '../workspaces/tenant-prisma.service';
import { ProfileLimitPolicy } from './profile-limit.policy';
import { toProfileDto } from './profile-mapper';
import { type ProfileQueueProducer, jobToDto } from './profile-queue.producer';

const SECONDS_PER_MINUTE = 60;

async function enqueueEmbed(
  tx: TenantTx,
  scope: WorkspaceContext,
  profileVersionId: string,
): Promise<void> {
  const jobKey = profileEmbedJobKey(profileVersionId);
  const payload = {
    jobKey,
    workspaceId: scope.workspaceId,
    userId: scope.userId,
    profileVersionId,
  };
  await tx.$executeRaw(Prisma.sql`
    insert into outbox (queue, job_name, job_key, payload)
    values ('profile', ${PROFILE_EMBED_JOB}, ${jobKey}, ${JSON.stringify(payload)}::jsonb)
    on conflict do nothing
  `);
}

@Injectable()
export class ProfilesService {
  constructor(
    @Inject(TenantPrismaService) private readonly tenantPrisma: TenantPrismaService,
    @Inject(ProfileLimitPolicy) private readonly limit: ProfileLimitPolicy,
    @Inject(PROFILE_QUEUE) private readonly queue: ProfileQueueProducer,
    @Inject(AUDIT_SERVICE) private readonly audit: AuditService,
    @Inject(IP_RATE_LIMITER) private readonly limiter: IpRateLimiter,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async list(): Promise<Page<CompanyProfileDto>> {
    const items = await this.tenantPrisma.run(async (tx) => {
      const profiles = await tx.companyProfile.findMany({
        where: { active: true },
        orderBy: { createdAt: 'asc' },
        take: 100,
      });
      return Promise.all(profiles.map((profile) => this.load(tx, profile.id)));
    });
    return { items, nextCursor: null };
  }

  get(profileId: string): Promise<CompanyProfileDto> {
    return this.tenantPrisma.run((tx) => this.load(tx, profileId));
  }

  async create(input: CreateProfileInput): Promise<CompanyProfileDto> {
    const scope = requireWorkspaceContext();
    return this.tenantPrisma.run(async (tx) => {
      await this.limit.assertCanCreate(tx, scope.workspaceId);
      await this.assertFileInWorkspace(tx, input.sourceFileId);
      const profileId = uuidv7();
      const versionId = uuidv7();
      await tx.companyProfile.create({
        data: { id: profileId, workspaceId: scope.workspaceId, name: input.name },
      });
      await this.insertVersion(tx, scope, profileId, versionId, 1, input);
      await tx.companyProfile.update({
        where: { id: profileId },
        data: { currentVersionId: versionId },
      });
      await enqueueEmbed(tx, scope, versionId);
      await this.audit.recordIn(tx, scope, AUDIT_ACTIONS.profileCreated, {
        type: 'profile',
        id: profileId,
      });
      return this.load(tx, profileId);
    });
  }

  async update(profileId: string, input: UpdateProfileInput): Promise<CompanyProfileDto> {
    const scope = requireWorkspaceContext();
    return this.tenantPrisma.run(async (tx) => {
      await tx.$queryRaw`select 1 from company_profiles where id = ${profileId}::uuid and active for update`;
      const profile = await tx.companyProfile.findFirst({ where: { id: profileId, active: true } });
      if (!profile) throw new ApiError('NOT_FOUND', 'Profile not found.');
      const latest = await tx.profileVersion.findFirst({
        where: { profileId },
        orderBy: { version: 'desc' },
        select: { version: true },
      });
      const current = latest?.version ?? 0;
      if (current !== input.expectedVersion) {
        throw new ApiError('CONFLICT_STALE', 'This profile changed. Reload and try again.', {
          currentVersion: current,
        });
      }
      await this.assertFileInWorkspace(tx, input.sourceFileId);
      const versionId = uuidv7();
      await this.insertVersion(tx, scope, profileId, versionId, current + 1, input);
      await tx.companyProfile.update({
        where: { id: profileId },
        data: { currentVersionId: versionId, name: input.name },
      });
      await enqueueEmbed(tx, scope, versionId);
      await this.audit.recordIn(
        tx,
        scope,
        AUDIT_ACTIONS.profileUpdated,
        { type: 'profile', id: profileId },
        { version: current + 1 },
      );
      return this.load(tx, profileId);
    });
  }

  async remove(profileId: string): Promise<void> {
    const scope = requireWorkspaceContext();
    await this.tenantPrisma.run(async (tx) => {
      const result = await tx.companyProfile.updateMany({
        where: { id: profileId, active: true },
        data: { active: false },
      });
      if (result.count === 0) throw new ApiError('NOT_FOUND', 'Profile not found.');
      await this.audit.recordIn(tx, scope, AUDIT_ACTIONS.profileDeleted, {
        type: 'profile',
        id: profileId,
      });
    });
  }

  async extract(request: ExtractRequest): Promise<{ jobId: string }> {
    const scope = requireWorkspaceContext();
    await this.consumeExtractQuota(scope.userId);
    const sha256 = await this.resolveSha(request);
    const jobId = await this.queue.enqueueExtract({
      jobKey: profileExtractJobKey(scope.workspaceId, sha256),
      workspaceId: scope.workspaceId,
      userId: scope.userId,
      fileId: request.fileId ?? null,
      text: request.text ?? null,
    });
    return { jobId };
  }

  async jobStatus(jobId: string): Promise<JobStatusDto> {
    const scope = requireWorkspaceContext();
    const job = await this.queue.getJob(jobId);
    const data = job?.data as { workspaceId?: unknown } | undefined;
    if (!job || data?.workspaceId !== scope.workspaceId) {
      throw new ApiError('NOT_FOUND', 'Job not found.');
    }
    return jobToDto(job);
  }

  private async resolveSha(request: ExtractRequest): Promise<string> {
    if (request.text !== undefined) {
      return createHash('sha256').update(request.text).digest('hex');
    }
    const file = await this.tenantPrisma.run((tx) =>
      tx.storedFile.findFirst({ where: { id: request.fileId ?? '' }, select: { sha256: true } }),
    );
    if (!file) throw new ApiError('NOT_FOUND', 'File not found.');
    return file.sha256;
  }

  private async consumeExtractQuota(userId: string): Promise<void> {
    const result = await this.limiter.consume(
      `extract-${userId}`,
      'profile-extract',
      this.env.EXTRACTS_PER_MINUTE,
      SECONDS_PER_MINUTE,
    );
    if (!result.allowed) {
      throw new ApiError('RATE_LIMITED', 'Too many requests. Try again shortly.', {
        retryAfterSeconds: result.retryAfterSeconds,
      });
    }
  }

  private async assertFileInWorkspace(tx: TenantTx, fileId: string | undefined): Promise<void> {
    if (fileId === undefined) return;
    const file = await tx.storedFile.findFirst({ where: { id: fileId }, select: { id: true } });
    if (!file) throw new ApiError('VALIDATION_FAILED', 'The source file was not found.');
  }

  private async insertVersion(
    tx: TenantTx,
    scope: WorkspaceContext,
    profileId: string,
    versionId: string,
    version: number,
    input: CreateProfileInput,
  ): Promise<void> {
    await tx.profileVersion.create({
      data: {
        id: versionId,
        workspaceId: scope.workspaceId,
        profileId,
        version,
        sourceFileId: input.sourceFileId ?? null,
        fields: input.fields,
        preferences: input.preferences,
        createdBy: scope.userId,
      },
    });
  }

  private async load(tx: TenantTx, profileId: string): Promise<CompanyProfileDto> {
    const profile = await tx.companyProfile.findFirst({ where: { id: profileId } });
    if (!profile) throw new ApiError('NOT_FOUND', 'Profile not found.');
    const versions = await tx.profileVersion.findMany({
      where: { profileId },
      orderBy: { version: 'desc' },
      select: { id: true, version: true, fields: true, preferences: true, sourceFileId: true, createdAt: true },
    });
    const current = versions.find((row) => row.id === profile.currentVersionId) ?? versions[0];
    return toProfileDto(profile, versions, current?.version ?? 0);
  }
}

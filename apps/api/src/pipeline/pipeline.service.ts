import { Inject, Injectable } from '@nestjs/common';
import type { DecisionBody, PipelineCreateInput } from '@noticelens/shared';
import { requireWorkspaceContext } from '../common/workspace-context';
import { ApiError } from '../errors/api-error';
import { TenantPrismaService } from '../workspaces/tenant-prisma.service';

export interface PipelineItemDto {
  id: string;
  tenderId: string;
  profileId: string | null;
  stage: string;
}

@Injectable()
export class PipelineService {
  constructor(@Inject(TenantPrismaService) private readonly tenantPrisma: TenantPrismaService) {}

  create(input: PipelineCreateInput): Promise<PipelineItemDto> {
    const { userId, workspaceId } = requireWorkspaceContext();
    return this.tenantPrisma.run(async (tx) => {
      const tender = await tx.tender.findUnique({ where: { id: input.tenderId }, select: { id: true } });
      if (!tender) throw new ApiError('NOT_FOUND', 'Tender not found.');
      if (input.profileId) {
        const profile = await tx.companyProfile.findFirst({
          where: { id: input.profileId, active: true },
          select: { id: true },
        });
        if (!profile) throw new ApiError('NOT_FOUND', 'Profile not found.');
      }
      const existing = await tx.pipelineItem.findFirst({ where: { tenderId: input.tenderId } });
      if (existing) return toDto(existing);
      const created = await tx.pipelineItem.upsert({
        where: { workspaceId_tenderId: { workspaceId, tenderId: input.tenderId } },
        update: {},
        create: {
          workspaceId,
          tenderId: input.tenderId,
          profileId: input.profileId ?? null,
          createdBy: userId,
        },
      });
      return toDto(created);
    });
  }

  decide(itemId: string, body: DecisionBody): Promise<{ decision: string; reason: string }> {
    const { userId, workspaceId } = requireWorkspaceContext();
    return this.tenantPrisma.run(async (tx) => {
      const item = await tx.pipelineItem.findFirst({ where: { id: itemId }, select: { id: true } });
      if (!item) throw new ApiError('NOT_FOUND', 'Pipeline item not found.');
      const data = { decision: body.decision, reason: body.reason, decidedBy: userId, decidedAt: new Date() };
      await tx.bidDecision.upsert({
        where: { itemId },
        update: data,
        create: { itemId, workspaceId, ...data },
      });
      return { decision: body.decision, reason: body.reason };
    });
  }
}

function toDto(item: { id: string; tenderId: string; profileId: string | null; stage: string }): PipelineItemDto {
  return { id: item.id, tenderId: item.tenderId, profileId: item.profileId, stage: item.stage };
}

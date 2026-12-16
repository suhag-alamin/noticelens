import { Body, Controller, Inject, Param, Post, Put } from '@nestjs/common';
import {
  decisionBodySchema,
  pipelineCreateSchema,
  type DecisionBody,
  type PipelineCreateInput,
} from '@noticelens/shared';
import { z } from 'zod';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Roles } from '../workspaces/roles';
import { WorkspaceScope } from '../workspaces/workspace-scope';
import { PipelineService, type PipelineItemDto } from './pipeline.service';

@Controller()
export class PipelineController {
  constructor(@Inject(PipelineService) private readonly pipeline: PipelineService) {}

  @Post('w/:workspaceId/pipeline')
  @WorkspaceScope()
  @Roles('member')
  create(
    @Body(new ZodValidationPipe(pipelineCreateSchema)) body: PipelineCreateInput,
  ): Promise<PipelineItemDto> {
    return this.pipeline.create(body);
  }

  @Put('w/:workspaceId/pipeline/:itemId/decision')
  @WorkspaceScope()
  @Roles('member')
  decide(
    @Param('itemId', new ZodValidationPipe(z.uuid())) itemId: string,
    @Body(new ZodValidationPipe(decisionBodySchema)) body: DecisionBody,
  ): Promise<{ decision: string; reason: string }> {
    return this.pipeline.decide(itemId, body);
  }
}

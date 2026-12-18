import { Body, Controller, Get, Inject, Param, Patch, Post, Put, Query } from '@nestjs/common';
import {
  type BoardItemDto,
  type CommentCreateInput,
  type DecisionBody,
  type PipelineActivityDto,
  type PipelineCreateInput,
  type PipelineMoveInput,
  commentCreateSchema,
  decisionBodySchema,
  pipelineBoardQuerySchema,
  pipelineCreateSchema,
  pipelineMoveSchema,
} from '@noticelens/shared';
import { z } from 'zod';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Roles } from '../workspaces/roles';
import { WorkspaceScope } from '../workspaces/workspace-scope';
import { ActivityService } from './activity.service';
import { PipelineService, type PipelineItemDto } from './pipeline.service';

const itemIdPipe = new ZodValidationPipe(z.uuid());

@Controller()
export class PipelineController {
  constructor(
    @Inject(PipelineService) private readonly pipeline: PipelineService,
    @Inject(ActivityService) private readonly activity: ActivityService,
  ) {}

  @Get('w/:workspaceId/pipeline')
  @WorkspaceScope()
  @Roles('viewer')
  board(
    @Query(new ZodValidationPipe(pipelineBoardQuerySchema)) query: { assigneeId?: string },
  ): Promise<BoardItemDto[]> {
    return this.pipeline.board(query.assigneeId);
  }

  @Post('w/:workspaceId/pipeline')
  @WorkspaceScope()
  @Roles('member')
  create(
    @Body(new ZodValidationPipe(pipelineCreateSchema)) body: PipelineCreateInput,
  ): Promise<PipelineItemDto> {
    return this.pipeline.create(body);
  }

  @Patch('w/:workspaceId/pipeline/:itemId')
  @WorkspaceScope()
  @Roles('member')
  move(
    @Param('itemId', itemIdPipe) itemId: string,
    @Body(new ZodValidationPipe(pipelineMoveSchema)) body: PipelineMoveInput,
  ): Promise<BoardItemDto> {
    return this.pipeline.move(itemId, body);
  }

  @Get('w/:workspaceId/pipeline/:itemId/events')
  @WorkspaceScope()
  @Roles('viewer')
  history(@Param('itemId', itemIdPipe) itemId: string): Promise<PipelineActivityDto[]> {
    return this.activity.history(itemId);
  }

  @Get('w/:workspaceId/pipeline/:itemId/comments')
  @WorkspaceScope()
  @Roles('viewer')
  comments(@Param('itemId', itemIdPipe) itemId: string): Promise<PipelineActivityDto[]> {
    return this.activity.comments(itemId);
  }

  @Post('w/:workspaceId/pipeline/:itemId/comments')
  @WorkspaceScope()
  @Roles('member')
  addComment(
    @Param('itemId', itemIdPipe) itemId: string,
    @Body(new ZodValidationPipe(commentCreateSchema)) body: CommentCreateInput,
  ): Promise<PipelineActivityDto> {
    return this.activity.addComment(itemId, body.body);
  }

  @Put('w/:workspaceId/pipeline/:itemId/decision')
  @WorkspaceScope()
  @Roles('member')
  decide(
    @Param('itemId', itemIdPipe) itemId: string,
    @Body(new ZodValidationPipe(decisionBodySchema)) body: DecisionBody,
  ): Promise<{ decision: string; reason: string }> {
    return this.pipeline.decide(itemId, body);
  }
}

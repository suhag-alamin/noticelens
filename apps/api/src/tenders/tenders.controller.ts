import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Post, Query } from '@nestjs/common';
import {
  feedQuerySchema,
  matchFeedbackSchema,
  updateMatchStatusSchema,
  type FeedItemDto,
  type FeedQuery,
  type MatchFeedbackInput,
  type MatchStatus,
  type Page,
  type UpdateMatchStatusInput,
} from '@noticelens/shared';
import { z } from 'zod';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Roles } from '../workspaces/roles';
import { WorkspaceScope } from '../workspaces/workspace-scope';
import { TendersService } from './tenders.service';

const idPipe = new ZodValidationPipe(z.uuid());

@Controller()
export class TendersController {
  constructor(@Inject(TendersService) private readonly tenders: TendersService) {}

  @Get('w/:workspaceId/tenders')
  @WorkspaceScope()
  feed(@Query(new ZodValidationPipe(feedQuerySchema)) query: FeedQuery): Promise<Page<FeedItemDto>> {
    return this.tenders.feed(query);
  }

  @Patch('w/:workspaceId/matches/:matchId')
  @WorkspaceScope()
  @Roles('member')
  updateStatus(
    @Param('matchId', idPipe) matchId: string,
    @Body(new ZodValidationPipe(updateMatchStatusSchema)) body: UpdateMatchStatusInput,
  ): Promise<{ status: MatchStatus }> {
    return this.tenders.updateStatus(matchId, body);
  }

  @Post('w/:workspaceId/matches/:matchId/feedback')
  @WorkspaceScope()
  @Roles('member')
  @HttpCode(204)
  feedback(
    @Param('matchId', idPipe) matchId: string,
    @Body(new ZodValidationPipe(matchFeedbackSchema)) body: MatchFeedbackInput,
  ): Promise<void> {
    return this.tenders.feedback(matchId, body);
  }
}

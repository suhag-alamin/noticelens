import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Post, Query } from '@nestjs/common';
import {
  bidAssistRequestSchema,
  detailQuerySchema,
  feedQuerySchema,
  matchFeedbackSchema,
  updateMatchStatusSchema,
  type BidAssistRequest,
  type DetailQuery,
  type FeedItemDto,
  type FeedQuery,
  type MatchFeedbackInput,
  type MatchStatus,
  type Page,
  type SimilarTenderDto,
  type TenderDetailDto,
  type UpdateMatchStatusInput,
} from '@noticelens/shared';
import { z } from 'zod';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Roles } from '../workspaces/roles';
import { WorkspaceScope } from '../workspaces/workspace-scope';
import { TenderDetailService, type BidAssistRequestResult } from './detail.service';
import { TendersService } from './tenders.service';

const idPipe = new ZodValidationPipe(z.uuid());

@Controller()
export class TendersController {
  constructor(
    @Inject(TendersService) private readonly tenders: TendersService,
    @Inject(TenderDetailService) private readonly detail: TenderDetailService,
  ) {}

  @Get('w/:workspaceId/tenders')
  @WorkspaceScope()
  feed(@Query(new ZodValidationPipe(feedQuerySchema)) query: FeedQuery): Promise<Page<FeedItemDto>> {
    return this.tenders.feed(query);
  }

  @Get('w/:workspaceId/tenders/:tenderId')
  @WorkspaceScope()
  detailOf(
    @Param('tenderId', idPipe) tenderId: string,
    @Query(new ZodValidationPipe(detailQuerySchema)) query: DetailQuery,
  ): Promise<TenderDetailDto> {
    return this.detail.detail(tenderId, query.profileId);
  }

  @Get('w/:workspaceId/tenders/:tenderId/similar')
  @WorkspaceScope()
  similar(@Param('tenderId', idPipe) tenderId: string): Promise<SimilarTenderDto[]> {
    return this.detail.similar(tenderId);
  }

  @Post('w/:workspaceId/tenders/:tenderId/bid-assist')
  @WorkspaceScope()
  @Roles('member')
  @HttpCode(200)
  bidAssist(
    @Param('tenderId', idPipe) tenderId: string,
    @Body(new ZodValidationPipe(bidAssistRequestSchema)) body: BidAssistRequest,
  ): Promise<BidAssistRequestResult> {
    return this.detail.requestBidAssist(tenderId, body.profileId);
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

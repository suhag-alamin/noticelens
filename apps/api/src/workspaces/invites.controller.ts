import { Controller, Get, HttpCode, Inject, Param, Post, Req, UseGuards } from '@nestjs/common';
import type { InvitePreviewDto, WorkspaceDetailDto } from '@noticelens/shared';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { AuthGuard } from '../auth/auth.guard';
import type { CurrentUserData } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { InviteAcceptService } from './invite-accept.service';

const tokenPipe = new ZodValidationPipe(z.string().min(20).max(100));

@Controller('invites')
export class InvitesController {
  constructor(@Inject(InviteAcceptService) private readonly accept: InviteAcceptService) {}

  @Get(':token')
  preview(@Param('token', tokenPipe) token: string): Promise<InvitePreviewDto> {
    return this.accept.preview(token);
  }

  @Post(':token/accept')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  acceptInvite(
    @CurrentUser() user: CurrentUserData,
    @Param('token', tokenPipe) token: string,
    @Req() request: FastifyRequest,
  ): Promise<WorkspaceDetailDto> {
    const agent = request.headers['user-agent'];
    return this.accept.accept(user, token, {
      ip: request.ip ?? null,
      userAgent: typeof agent === 'string' ? agent : null,
    });
  }
}

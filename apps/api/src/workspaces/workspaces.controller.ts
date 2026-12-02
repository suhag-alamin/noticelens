import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  type CreateWorkspaceInput,
  type InviteCreateInput,
  type MemberRolePatchInput,
  type PageQuery,
  type UpdateWorkspaceInput,
  type WorkspaceDetailDto,
  createWorkspaceSchema,
  inviteCreateSchema,
  memberRolePatchSchema,
  pageQuerySchema,
  uuidPageQuerySchema,
  updateWorkspaceSchema,
} from '@tenderlens/shared';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { AuthGuard } from '../auth/auth.guard';
import type { CurrentUserData } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { InvitesService } from './invites.service';
import { MembersService } from './members.service';
import { Roles } from './roles';
import { WorkspaceScope } from './workspace-scope';
import { WorkspacesService } from './workspaces.service';

const userIdPipe = new ZodValidationPipe(z.string().min(1).max(200));

function requestMeta(request: FastifyRequest): { ip: string | null; userAgent: string | null } {
  const agent = request.headers['user-agent'];
  return { ip: request.ip ?? null, userAgent: typeof agent === 'string' ? agent : null };
}

@Controller()
export class WorkspacesController {
  constructor(
    @Inject(WorkspacesService) private readonly workspaces: WorkspacesService,
    @Inject(MembersService) private readonly members: MembersService,
    @Inject(InvitesService) private readonly invites: InvitesService,
  ) {}

  @Post('workspaces')
  @UseGuards(AuthGuard)
  create(
    @CurrentUser() user: CurrentUserData,
    @Body(new ZodValidationPipe(createWorkspaceSchema)) body: CreateWorkspaceInput,
    @Req() request: FastifyRequest,
  ): Promise<WorkspaceDetailDto> {
    return this.workspaces.create(user, body, requestMeta(request));
  }

  @Get('w/:workspaceId')
  @WorkspaceScope()
  get(): Promise<WorkspaceDetailDto> {
    return this.workspaces.get();
  }

  @Patch('w/:workspaceId')
  @WorkspaceScope()
  @Roles('admin')
  update(
    @Body(new ZodValidationPipe(updateWorkspaceSchema)) body: UpdateWorkspaceInput,
  ): Promise<WorkspaceDetailDto> {
    return this.workspaces.update(body);
  }

  @Delete('w/:workspaceId')
  @WorkspaceScope()
  @Roles('owner')
  @HttpCode(204)
  remove(): Promise<void> {
    return this.workspaces.remove();
  }

  @Get('w/:workspaceId/members')
  @WorkspaceScope()
  listMembers(@Query(new ZodValidationPipe(pageQuerySchema)) query: PageQuery) {
    return this.members.list(query);
  }

  @Patch('w/:workspaceId/members/:userId')
  @WorkspaceScope()
  @Roles('admin')
  @HttpCode(204)
  changeRole(
    @Param('userId', userIdPipe) userId: string,
    @Body(new ZodValidationPipe(memberRolePatchSchema)) body: MemberRolePatchInput,
  ): Promise<void> {
    return this.members.changeRole(userId, body.role);
  }

  @Delete('w/:workspaceId/members/:userId')
  @WorkspaceScope()
  @HttpCode(204)
  removeMember(@Param('userId', userIdPipe) userId: string): Promise<void> {
    return this.members.remove(userId);
  }

  @Get('w/:workspaceId/invites')
  @WorkspaceScope()
  @Roles('admin')
  listInvites(@Query(new ZodValidationPipe(uuidPageQuerySchema)) query: PageQuery) {
    return this.invites.list(query);
  }

  @Post('w/:workspaceId/invites')
  @WorkspaceScope()
  @Roles('admin')
  createInvite(@Body(new ZodValidationPipe(inviteCreateSchema)) body: InviteCreateInput) {
    return this.invites.create(body);
  }

  @Delete('w/:workspaceId/invites/:inviteId')
  @WorkspaceScope()
  @Roles('admin')
  @HttpCode(204)
  revokeInvite(
    @Param('inviteId', new ZodValidationPipe(z.uuid())) inviteId: string,
  ): Promise<void> {
    return this.invites.revoke(inviteId);
  }
}

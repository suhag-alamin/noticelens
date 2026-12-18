import { Body, Controller, Get, HttpCode, Inject, Post, Query } from '@nestjs/common';
import {
  type NotificationListDto,
  type NotificationsQuery,
  type NotificationsReadInput,
  notificationsQuerySchema,
  notificationsReadSchema,
} from '@noticelens/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Roles } from '../workspaces/roles';
import { WorkspaceScope } from '../workspaces/workspace-scope';
import { NotificationsService } from './notifications.service';

@Controller()
export class NotificationsController {
  constructor(@Inject(NotificationsService) private readonly notifications: NotificationsService) {}

  @Get('w/:workspaceId/notifications')
  @WorkspaceScope()
  @Roles('viewer')
  list(
    @Query(new ZodValidationPipe(notificationsQuerySchema)) query: NotificationsQuery,
  ): Promise<NotificationListDto> {
    return this.notifications.list(query);
  }

  @Post('w/:workspaceId/notifications/read')
  @HttpCode(200)
  @WorkspaceScope()
  @Roles('viewer')
  markRead(
    @Body(new ZodValidationPipe(notificationsReadSchema)) body: NotificationsReadInput,
  ): Promise<{ unreadCount: number }> {
    return this.notifications.markRead(body.ids);
  }
}

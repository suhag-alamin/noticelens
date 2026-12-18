import { Inject, Injectable } from '@nestjs/common';
import type { NotificationItemDto, NotificationListDto, NotificationsQuery } from '@noticelens/shared';
import { requireWorkspaceContext } from '../common/workspace-context';
import { TenantPrismaService } from '../workspaces/tenant-prisma.service';
import { toNotificationItem } from './notification-mapper';

@Injectable()
export class NotificationsService {
  constructor(@Inject(TenantPrismaService) private readonly tenantPrisma: TenantPrismaService) {}

  list(query: NotificationsQuery): Promise<NotificationListDto> {
    const { userId } = requireWorkspaceContext();
    return this.tenantPrisma.run(async (tx) => {
      const [rows, unreadCount] = await Promise.all([
        tx.notification.findMany({
          where: { userId, ...(query.cursor ? { id: { lt: query.cursor } } : {}) },
          orderBy: { id: 'desc' },
          take: query.limit + 1,
        }),
        tx.notification.count({ where: { userId, readAt: null } }),
      ]);
      const page = rows.slice(0, query.limit);
      const last = page[page.length - 1];
      const items = page.map(toNotificationItem).filter((item): item is NotificationItemDto => item !== null);
      return { items, nextCursor: rows.length > query.limit && last ? last.id : null, unreadCount };
    });
  }

  markRead(ids: readonly string[] | undefined): Promise<{ unreadCount: number }> {
    const { userId } = requireWorkspaceContext();
    return this.tenantPrisma.run(async (tx) => {
      await tx.notification.updateMany({
        where: { userId, readAt: null, ...(ids && ids.length > 0 ? { id: { in: [...ids] } } : {}) },
        data: { readAt: new Date() },
      });
      return { unreadCount: await tx.notification.count({ where: { userId, readAt: null } }) };
    });
  }
}

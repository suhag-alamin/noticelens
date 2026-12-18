import type { TenantTx } from '@noticelens/db';
import { uuidv7 } from '../common/uuid';
import type { NotificationEventDto, NotificationKind } from '@noticelens/shared';

export interface ItemContext {
  itemId: string;
  tenderId: string;
  title: string;
  actorName: string;
}

export async function loadItemContext(
  tx: TenantTx,
  itemId: string,
  actorId: string,
): Promise<ItemContext | null> {
  const item = await tx.pipelineItem.findFirst({
    where: { id: itemId },
    select: { tenderId: true },
  });
  if (!item) return null;
  const [version, actor] = await Promise.all([
    tx.tenderVersion.findFirst({
      where: { tenderId: item.tenderId, isCurrent: true },
      select: { titleEn: true, titleOriginal: true },
    }),
    tx.user.findUnique({ where: { id: actorId }, select: { name: true, email: true } }),
  ]);
  return {
    itemId,
    tenderId: item.tenderId,
    title: version?.titleEn ?? version?.titleOriginal ?? 'Untitled tender',
    actorName: actor?.name ?? actor?.email ?? 'A teammate',
  };
}

export async function notifyUsers(
  tx: TenantTx,
  workspaceId: string,
  kind: Extract<NotificationKind, 'assigned' | 'mention'>,
  recipients: readonly string[],
  context: ItemContext,
  extra: Record<string, string> = {},
): Promise<NotificationEventDto[]> {
  const events: NotificationEventDto[] = [];
  for (const userId of recipients) {
    const id = uuidv7();
    await tx.notification.createMany({
      data: {
        id,
        workspaceId,
        userId,
        kind,
        payload: {
          itemId: context.itemId,
          tenderId: context.tenderId,
          title: context.title,
          byName: context.actorName,
          ...extra,
        },
      },
    });
    events.push({ type: 'notification', workspaceId, userId, notificationId: id, kind });
  }
  return events;
}

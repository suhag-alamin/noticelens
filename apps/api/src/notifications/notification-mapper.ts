import type { NotificationItemDto, NotificationKind } from '@noticelens/shared';

interface NotificationRow {
  id: string;
  kind: string;
  payload: unknown;
  readAt: Date | null;
  createdAt: Date;
}

interface Payload {
  title?: string;
  tenderId?: string;
  byName?: string;
  score?: number;
}

const FALLBACK_TITLE = 'Untitled tender';

function describe(kind: NotificationKind, payload: Payload): { title: string; body: string } {
  const body = payload.title ?? FALLBACK_TITLE;
  const who = payload.byName ?? 'A teammate';
  switch (kind) {
    case 'match_high':
      return { title: `New strong match: ${Math.round(payload.score ?? 0)}`, body };
    case 'assigned':
      return { title: `${who} assigned you a tender`, body };
    case 'mention':
      return { title: `${who} mentioned you`, body };
    case 'deadline':
      return { title: 'Deadline in 3 days', body };
  }
}

function isKind(value: string): value is NotificationKind {
  return ['match_high', 'deadline', 'assigned', 'mention'].includes(value);
}

export function toNotificationItem(row: NotificationRow): NotificationItemDto | null {
  if (!isKind(row.kind)) return null;
  const payload = (row.payload ?? {}) as Payload;
  const { title, body } = describe(row.kind, payload);
  return {
    id: row.id,
    kind: row.kind,
    title,
    body,
    href: payload.tenderId ? `/app/tenders/${payload.tenderId}` : '/app/notifications',
    at: row.createdAt.toISOString(),
    isRead: row.readAt !== null,
  };
}

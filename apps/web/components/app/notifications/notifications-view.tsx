'use client';

import Link from 'next/link';
import { AtSign, CalendarClock, Sparkles, UserCheck, type LucideIcon } from 'lucide-react';
import type { NotificationItemDto } from '@noticelens/shared';
import { Button } from '@/components/ui/button';
import { BlockSkeleton, PageHeader } from '@/components/app/page-header';
import { ErrorState } from '@/components/app/state/state-boundary';
import { dayBucket, formatRelative } from '@/lib/format';
import { useMarkRead, useNotifications } from './use-notifications';

const ICONS: Record<NotificationItemDto['kind'], LucideIcon> = {
  match_high: Sparkles,
  deadline: CalendarClock,
  assigned: UserCheck,
  mention: AtSign,
};

const BUCKETS = ['Today', 'Yesterday', 'Earlier this week', 'Older'] as const;

export function NotificationsSkeleton() {
  return (
    <div className="flex flex-col gap-3">
      <BlockSkeleton className="h-10 w-56" />
      {Array.from({ length: 5 }, (_, index) => (
        <BlockSkeleton key={index} className="h-16" />
      ))}
    </div>
  );
}

export function NotificationsView() {
  const query = useNotifications();
  const markRead = useMarkRead();
  if (query.isPending) return <NotificationsSkeleton />;
  if (query.isError) return <ErrorState onRetry={() => void query.refetch()} />;
  const { items, unreadCount } = query.data;
  const now = new Date();
  return (
    <div>
      <PageHeader
        title="Notifications"
        description={unreadCount > 0 ? `${unreadCount} unread` : 'Everything is read'}
        actions={
          <Button
            variant="secondary"
            onClick={() => markRead.mutate(undefined)}
            disabled={unreadCount === 0}
          >
            Mark all read
          </Button>
        }
      />
      {items.length === 0 ? (
        <p className="text-sm text-ink-muted">
          Mentions, assignments and strong matches show up here.
        </p>
      ) : null}
      <div className="flex flex-col gap-6">
        {BUCKETS.map((bucket) => {
          const group = items.filter((entry) => dayBucket(entry.at, now) === bucket);
          if (group.length === 0) return null;
          return (
            <section key={bucket} aria-labelledby={`bucket-${bucket}`}>
              <h2 id={`bucket-${bucket}`} className="mb-2 text-sm font-semibold text-ink-muted">
                {bucket}
              </h2>
              <ul className="overflow-hidden rounded-lg border border-border bg-card">
                {group.map((entry) => {
                  const Icon = ICONS[entry.kind];
                  return (
                    <li key={entry.id} className="border-b border-border last:border-b-0">
                      <Link
                        href={entry.href}
                        onClick={() => {
                          if (!entry.isRead) markRead.mutate([entry.id]);
                        }}
                        className="flex items-start gap-3 px-4 py-3 hover:bg-surface-sunken"
                      >
                        <Icon className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className={`block text-base ${entry.isRead ? '' : 'font-semibold'}`}>
                            {entry.isRead ? null : <span className="sr-only">Unread: </span>}
                            {entry.title}
                          </span>
                          <span className="block truncate text-sm text-ink-muted">{entry.body}</span>
                        </span>
                        <span className="shrink-0 text-xs text-ink-muted">
                          {formatRelative(entry.at, now)}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

'use client';

import * as React from 'react';
import Link from 'next/link';
import { AtSign, CalendarClock, Sparkles, UserCheck, type LucideIcon } from 'lucide-react';
import type { NotificationDto } from '@tenderlens/shared';
import { Button } from '@/components/ui/button';
import { BlockSkeleton, PageHeader } from '@/components/app/page-header';
import { useAppStore } from '@/components/app/app-store';
import { dayBucket, formatRelative } from '@/lib/format';
import { NOTIFICATIONS } from '@/lib/mock/workspace';

const ICONS: Record<NotificationDto['kind'], LucideIcon> = {
  match: Sparkles,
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
  const { state, unreadCount, markAllRead, markNotificationRead } = useAppStore();
  return (
    <div>
      <PageHeader
        title="Notifications"
        description={unreadCount > 0 ? `${unreadCount} unread` : 'Everything is read'}
        actions={
          <Button variant="secondary" onClick={markAllRead} disabled={unreadCount === 0}>
            Mark all read
          </Button>
        }
      />
      <div className="flex flex-col gap-6">
        {BUCKETS.map((bucket) => {
          const items = NOTIFICATIONS.filter((entry) => dayBucket(entry.at) === bucket);
          if (items.length === 0) return null;
          return (
            <section key={bucket} aria-labelledby={`bucket-${bucket}`}>
              <h2 id={`bucket-${bucket}`} className="mb-2 text-sm font-semibold text-ink-muted">
                {bucket}
              </h2>
              <ul className="overflow-hidden rounded-lg border border-border bg-card">
                {items.map((entry) => {
                  const Icon = ICONS[entry.kind];
                  const isUnread = !state.readNotifications.includes(entry.id);
                  return (
                    <li key={entry.id} className="border-b border-border last:border-b-0">
                      <Link
                        href={entry.href}
                        onClick={() => markNotificationRead(entry.id)}
                        className="flex items-start gap-3 px-4 py-3 hover:bg-surface-sunken"
                      >
                        <Icon className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className={`block text-base ${isUnread ? 'font-semibold' : ''}`}>
                            {isUnread ? <span className="sr-only">Unread: </span> : null}
                            {entry.title}
                          </span>
                          <span className="block truncate text-sm text-ink-muted">
                            {entry.body}
                          </span>
                        </span>
                        <span className="shrink-0 text-xs text-ink-muted">
                          {formatRelative(entry.at)}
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

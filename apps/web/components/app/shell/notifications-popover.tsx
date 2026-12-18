'use client';

import Link from 'next/link';
import { Bell } from 'lucide-react';
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import {
  useMarkRead,
  useNotifications,
} from '@/components/app/notifications/use-notifications';
import { formatRelative } from '@/lib/format';

const PREVIEW_COUNT = 5;
const MAX_BADGE = 99;

export function NotificationsPopover() {
  const query = useNotifications();
  const markRead = useMarkRead();
  const unreadCount = query.data?.unreadCount ?? 0;
  const items = (query.data?.items ?? []).slice(0, PREVIEW_COUNT);
  const now = new Date();
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="secondary"
          size="icon"
          aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
          className="relative"
        >
          <Bell aria-hidden />
          {unreadCount > 0 ? (
            <span
              aria-hidden
              className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-pill bg-accent px-1 font-mono text-xs text-accent-ink"
            >
              {unreadCount > MAX_BADGE ? `${MAX_BADGE}+` : unreadCount}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent>
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="text-base font-semibold">Notifications</h2>
          <Button
            variant="link"
            size="sm"
            onClick={() => markRead.mutate(undefined)}
            disabled={unreadCount === 0}
          >
            Mark all read
          </Button>
        </div>
        {items.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-ink-muted">You are all caught up.</p>
        ) : (
          <ul className="max-h-96 overflow-y-auto">
            {items.map((entry) => (
              <li key={entry.id} className="border-b border-border last:border-b-0">
                <PopoverClose asChild>
                  <Link
                    href={entry.href}
                    onClick={() => {
                      if (!entry.isRead) markRead.mutate([entry.id]);
                    }}
                    className="flex gap-3 px-4 py-3 hover:bg-surface-sunken"
                  >
                    <span
                      className={`mt-2 size-2 shrink-0 rounded-pill ${entry.isRead ? 'bg-transparent' : 'bg-accent'}`}
                      aria-hidden
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">
                        {entry.isRead ? null : <span className="sr-only">Unread: </span>}
                        {entry.title}
                      </span>
                      <span className="block truncate text-sm text-ink-muted">{entry.body}</span>
                      <span className="block text-xs text-ink-muted">
                        {formatRelative(entry.at, now)}
                      </span>
                    </span>
                  </Link>
                </PopoverClose>
              </li>
            ))}
          </ul>
        )}
        <div className="border-t border-border p-2">
          <PopoverClose asChild>
            <Link
              href="/app/notifications"
              className="flex h-11 items-center justify-center rounded text-sm font-medium text-accent hover:bg-surface-sunken"
            >
              View all notifications
            </Link>
          </PopoverClose>
        </div>
      </PopoverContent>
    </Popover>
  );
}

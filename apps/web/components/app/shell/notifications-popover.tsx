'use client';

import * as React from 'react';
import Link from 'next/link';
import { Bell } from 'lucide-react';
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { formatRelative } from '@/lib/format';
import { NOTIFICATIONS } from '@/lib/mock/workspace';
import { useAppStore } from '@/components/app/app-store';

const PREVIEW_COUNT = 5;

export function NotificationsPopover() {
  const { state, unreadCount, markAllRead, markNotificationRead } = useAppStore();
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
            <span className="absolute top-2 right-2 size-2.5 rounded-pill bg-danger" aria-hidden />
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent>
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="text-base font-semibold">Notifications</h2>
          <Button variant="link" size="sm" onClick={markAllRead} disabled={unreadCount === 0}>
            Mark all read
          </Button>
        </div>
        <ul className="max-h-96 overflow-y-auto">
          {NOTIFICATIONS.slice(0, PREVIEW_COUNT).map((entry) => {
            const isUnread = !state.readNotifications.includes(entry.id);
            return (
              <li key={entry.id} className="border-b border-border last:border-b-0">
                <PopoverClose asChild>
                  <Link
                    href={entry.href}
                    onClick={() => markNotificationRead(entry.id)}
                    className="flex gap-3 px-4 py-3 hover:bg-surface-sunken"
                  >
                    <span
                      className={`mt-2 size-2 shrink-0 rounded-pill ${isUnread ? 'bg-accent' : 'bg-transparent'}`}
                      aria-hidden
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">
                        {isUnread ? <span className="sr-only">Unread: </span> : null}
                        {entry.title}
                      </span>
                      <span className="block truncate text-sm text-ink-muted">{entry.body}</span>
                      <span className="block text-xs text-ink-muted">
                        {formatRelative(entry.at)}
                      </span>
                    </span>
                  </Link>
                </PopoverClose>
              </li>
            );
          })}
        </ul>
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

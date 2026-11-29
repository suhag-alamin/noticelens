import type { Metadata } from 'next';
import { StateBoundary } from '@/components/app/state/state-boundary';
import {
  NotificationsSkeleton,
  NotificationsView,
} from '@/components/app/notifications/notifications-view';
import { resolveScreenState, type StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'Notifications' };

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<StateSearchParams>;
}) {
  return (
    <StateBoundary
      title="Notifications"
      state={resolveScreenState(await searchParams)}
      skeleton={<NotificationsSkeleton />}
      empty={{
        title: 'You are all caught up',
        description: 'New matches, deadlines, assignments and mentions show up here.',
      }}
    >
      <NotificationsView />
    </StateBoundary>
  );
}

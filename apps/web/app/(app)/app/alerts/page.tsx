import type { Metadata } from 'next';
import { StateBoundary } from '@/components/app/state/state-boundary';
import { AlertsSkeleton, AlertsView } from '@/components/app/alerts/alerts-view';
import { resolveScreenState, type StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'Alerts' };

export default async function AlertsPage({
  searchParams,
}: {
  searchParams: Promise<StateSearchParams>;
}) {
  return (
    <StateBoundary
      title="Alerts"
      state={resolveScreenState(await searchParams)}
      skeleton={<AlertsSkeleton />}
      empty={{
        title: 'No alerts yet',
        description: 'Create an alert to get a digest when new tenders match your profile.',
      }}
    >
      <AlertsView />
    </StateBoundary>
  );
}

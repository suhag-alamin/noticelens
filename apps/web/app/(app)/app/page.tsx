import type { Metadata } from 'next';
import { StateBoundary } from '@/components/app/state/state-boundary';
import { DashboardView, DashboardSkeleton } from '@/components/app/dashboard/dashboard-view';
import { resolveScreenState, type StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'Dashboard' };

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<StateSearchParams>;
}) {
  const state = resolveScreenState(await searchParams);
  return (
    <StateBoundary
      title="Dashboard"
      state={state}
      skeleton={<DashboardSkeleton />}
      empty={{
        title: 'No matches yet',
        description:
          'Your first matches appear within a few minutes of creating a company profile.',
      }}
    >
      <DashboardView />
    </StateBoundary>
  );
}

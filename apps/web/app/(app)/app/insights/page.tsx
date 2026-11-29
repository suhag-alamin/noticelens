import type { Metadata } from 'next';
import { StateBoundary } from '@/components/app/state/state-boundary';
import { InsightsSkeleton, InsightsView } from '@/components/app/insights/insights-view';
import { resolveScreenState, type StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'Insights' };

export default async function InsightsPage({
  searchParams,
}: {
  searchParams: Promise<StateSearchParams>;
}) {
  return (
    <StateBoundary
      title="Insights"
      state={resolveScreenState(await searchParams)}
      skeleton={<InsightsSkeleton />}
      empty={{
        title: 'Not enough data yet',
        description:
          'Insights appear once a few days of notices have been ingested for your countries and CPV codes.',
      }}
    >
      <InsightsView />
    </StateBoundary>
  );
}

import type { Metadata } from 'next';
import { StateBoundary } from '@/components/app/state/state-boundary';
import { FeedSkeleton, FeedView } from '@/components/app/tenders/feed-view';
import { resolveScreenState, type StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'Tenders' };

export default async function TendersPage({
  searchParams,
}: {
  searchParams: Promise<StateSearchParams>;
}) {
  const state = resolveScreenState(await searchParams);
  return (
    <StateBoundary
      title="Tenders"
      state={state}
      skeleton={<FeedSkeleton />}
      empty={{
        title: 'No tenders match these filters',
        description:
          'Lower the minimum score or widen the countries. Your profile still matches new notices every hour.',
      }}
    >
      <FeedView />
    </StateBoundary>
  );
}

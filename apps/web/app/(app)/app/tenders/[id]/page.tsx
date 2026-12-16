import type { Metadata } from 'next';
import { StateBoundary } from '@/components/app/state/state-boundary';
import { DetailSkeleton, DetailView } from '@/components/app/tenders/detail/detail-view';
import { resolveScreenState, type StateSearchParams } from '@/lib/force-state';

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<StateSearchParams & { tab?: string }>;
}

export const metadata: Metadata = { title: 'Tender' };

export default async function TenderDetailPage({ params, searchParams }: PageProps) {
  const { id } = await params;
  const query = await searchParams;
  return (
    <StateBoundary
      title="Tender"
      state={resolveScreenState(query)}
      skeleton={<DetailSkeleton />}
      empty={{
        title: 'This tender is no longer available',
        description: 'It was withdrawn or archived. Go back to the feed to find similar notices.',
      }}
    >
      <DetailView tenderId={id} initialTab={query.tab ?? 'overview'} />
    </StateBoundary>
  );
}

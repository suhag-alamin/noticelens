import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { StateBoundary } from '@/components/app/state/state-boundary';
import { DetailSkeleton, DetailView } from '@/components/app/tenders/detail/detail-view';
import { resolveScreenState, type StateSearchParams } from '@/lib/force-state';
import { getTender } from '@/lib/mock/tenders';

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<StateSearchParams & { tab?: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const tender = getTender((await params).id);
  return { title: tender?.title ?? 'Tender' };
}

export default async function TenderDetailPage({ params, searchParams }: PageProps) {
  const { id } = await params;
  const query = await searchParams;
  const tender = getTender(id);
  if (!tender) notFound();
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

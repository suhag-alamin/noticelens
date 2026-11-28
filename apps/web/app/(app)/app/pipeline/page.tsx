import type { Metadata } from 'next';
import Link from 'next/link';
import { StateBoundary } from '@/components/app/state/state-boundary';
import { PipelineSkeleton, PipelineView } from '@/components/app/pipeline/pipeline-view';
import { buttonVariants } from '@/components/ui/button';
import { resolveScreenState, type StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'Pipeline' };

export default async function PipelinePage({
  searchParams,
}: {
  searchParams: Promise<StateSearchParams>;
}) {
  const state = resolveScreenState(await searchParams);
  return (
    <StateBoundary
      title="Pipeline"
      state={state}
      skeleton={<PipelineSkeleton />}
      empty={{
        title: 'Your pipeline is empty',
        description: 'Save a tender from the feed to start tracking it through the stages.',
        action: (
          <Link href="/app/tenders" className={buttonVariants()}>
            Browse tenders
          </Link>
        ),
      }}
    >
      <PipelineView />
    </StateBoundary>
  );
}

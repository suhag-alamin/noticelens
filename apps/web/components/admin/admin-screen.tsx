import * as React from 'react';
import { StateBoundary, type EmptyCopy } from '@/components/app/state/state-boundary';
import { BlockSkeleton, PageHeader } from '@/components/app/page-header';
import { resolveScreenState, type StateSearchParams } from '@/lib/force-state';

interface AdminScreenProps {
  searchParams: Promise<StateSearchParams>;
  title: string;
  description: string;
  empty: EmptyCopy;
  children: React.ReactNode;
}

export async function AdminScreen({
  searchParams,
  title,
  description,
  empty,
  children,
}: AdminScreenProps) {
  const state = resolveScreenState(await searchParams);
  const isShown = state === null || state === 'partial' || state === 'limit';
  return (
    <div>
      <PageHeader title={title} description={description} />
      <StateBoundary
        state={state}
        skeleton={
          <div className="flex flex-col gap-4">
            <BlockSkeleton className="h-24" />
            <BlockSkeleton className="h-72" />
          </div>
        }
        empty={empty}
      >
        {isShown ? children : null}
      </StateBoundary>
    </div>
  );
}

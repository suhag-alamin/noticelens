import * as React from 'react';
import { StateBoundary, type EmptyCopy } from '@/components/app/state/state-boundary';
import { BlockSkeleton } from '@/components/app/page-header';
import { resolveScreenState, type StateSearchParams } from '@/lib/force-state';

interface SettingsScreenProps {
  searchParams: Promise<StateSearchParams>;
  empty: EmptyCopy;
  children: React.ReactNode;
}

export async function SettingsScreen({ searchParams, empty, children }: SettingsScreenProps) {
  const state = resolveScreenState(await searchParams);
  return (
    <StateBoundary
      state={state}
      skeleton={
        <div className="flex flex-col gap-4">
          <BlockSkeleton className="h-40" />
          <BlockSkeleton className="h-64" />
        </div>
      }
      empty={empty}
    >
      {children}
    </StateBoundary>
  );
}

export function SettingsCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  const id = React.useId();
  return (
    <section aria-labelledby={id} className="rounded-lg border border-border bg-card p-5">
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      {description ? <p className="mt-1 text-sm text-ink-muted">{description}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

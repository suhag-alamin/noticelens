'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Lock, RefreshCw, TriangleAlert } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/app/page-header';
import { cn } from '@/lib/utils';
import type { ScreenState } from '@/lib/force-state';

const PartialContext = React.createContext(false);

export function useIsPartial(): boolean {
  return React.useContext(PartialContext);
}

export interface EmptyCopy {
  title: string;
  description: string;
  action?: React.ReactNode;
}

interface StateBoundaryProps {
  state: ScreenState | null;
  title?: string;
  skeleton: React.ReactNode;
  empty: EmptyCopy;
  children: React.ReactNode;
}

const MOCK_REQUEST_ID = 'req_7f3a91c2e4b8';

function useResetState(): () => void {
  const router = useRouter();
  const pathname = usePathname();
  return React.useCallback(() => router.replace(pathname), [router, pathname]);
}

export function ErrorState({ onRetry }: { onRetry?: () => void }) {
  const reset = useResetState();
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 rounded-lg border border-danger/40 bg-surface-raised px-6 py-12 text-center"
    >
      <TriangleAlert className="size-8 text-danger" aria-hidden />
      <h2 className="text-lg font-semibold">We could not load this page</h2>
      <p className="max-w-md text-base text-ink-muted">
        Something went wrong on our side. Try again. If it keeps happening, send us the request ID
        below.
      </p>
      <p className="font-mono text-sm text-ink-muted">Request ID: {MOCK_REQUEST_ID}</p>
      <Button variant="secondary" onClick={onRetry ?? reset}>
        <RefreshCw aria-hidden /> Try again
      </Button>
    </div>
  );
}

export function PermissionDenied() {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-border bg-surface-raised px-6 py-12 text-center">
      <Lock className="size-8 text-ink-muted" aria-hidden />
      <h2 className="text-lg font-semibold">You do not have access to this page</h2>
      <p className="max-w-md text-base text-ink-muted">
        Your role in this workspace does not include this area. Ask a workspace owner or admin to
        change your role.
      </p>
      <Link href="/app" className={buttonVariants({ variant: 'secondary' })}>
        Back to dashboard
      </Link>
    </div>
  );
}

export function PlanLimitBanner({ message, className }: { message?: string; className?: string }) {
  return (
    <div
      role="status"
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-highlight px-4 py-3 text-sm text-ink',
        className,
      )}
    >
      <p>
        <strong className="font-semibold">Plan limit reached.</strong>{' '}
        {message ?? 'You used all of your included actions for this plan. Upgrade to continue.'}
      </p>
      <Link href="/app/settings/billing" className={buttonVariants({ size: 'sm' })}>
        View plans
      </Link>
    </div>
  );
}

export function StateBoundary({ state, title, skeleton, empty, children }: StateBoundaryProps) {
  const isReplacing =
    state === 'loading' || state === 'error' || state === 'denied' || state === 'empty';
  const heading = isReplacing && title ? <PageHeader title={title} /> : null;
  if (state === 'loading') {
    return (
      <div aria-busy="true">
        {heading}
        <p role="status" className="sr-only">
          Loading
        </p>
        {skeleton}
      </div>
    );
  }
  if (state === 'error') {
    return (
      <>
        {heading}
        <ErrorState />
      </>
    );
  }
  if (state === 'denied') {
    return (
      <>
        {heading}
        <PermissionDenied />
      </>
    );
  }
  if (state === 'empty') {
    return (
      <>
        {heading}
        <EmptyState title={empty.title} description={empty.description} action={empty.action} />
      </>
    );
  }
  return (
    <PartialContext.Provider value={state === 'partial'}>
      {state === 'limit' ? <PlanLimitBanner className="mb-4" /> : null}
      {children}
    </PartialContext.Provider>
  );
}

export function PartialNotice({ children = 'AI summary pending' }: { children?: React.ReactNode }) {
  return (
    <p
      role="status"
      className="flex items-center gap-2 rounded-lg border border-dashed border-border-strong bg-surface-sunken px-4 py-3 text-sm text-ink-muted"
    >
      <span
        className="size-2 animate-pulse rounded-pill bg-accent motion-reduce:animate-none"
        aria-hidden
      />
      {children}. This usually takes a few minutes. The rest of the page is ready to use.
    </p>
  );
}

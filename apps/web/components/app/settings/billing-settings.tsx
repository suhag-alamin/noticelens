'use client';

import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { BillingSummaryDto, PaidPlanCode } from '@tenderlens/shared';
import { useWorkspace } from '@/components/app/workspace-context';
import { ErrorState } from '@/components/app/state/state-boundary';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { billingApi } from '@/lib/api/billing';
import { describeBillingError } from '@/lib/api/billing-errors';
import {
  PAID_PLANS,
  formatPrice,
  isPaid,
  parsePaidPlan,
  usagePercent,
  usageRows,
} from '@/lib/billing-view';
import { formatDate } from '@/lib/format';
import { SettingsCard } from './settings-screen';

const POLL_INTERVAL_MS = 2_000;
const POLL_TIMEOUT_MS = 30_000;

type LoadState =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; summary: BillingSummaryDto };

const STATUS_BADGE = {
  active: { label: 'Active', variant: 'success' },
  trialing: { label: 'Trial', variant: 'accent' },
  past_due: { label: 'Payment failed', variant: 'danger' },
  canceled: { label: 'Canceled', variant: 'neutral' },
} as const;

export function BillingSettings() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { toast } = useToast();
  const { current } = useWorkspace();
  const workspaceId = current.workspaceId;
  const isOwner = current.role === 'owner';
  const returnedFromCheckout = params.get('checkout') === 'success';
  const requestedPlan = parsePaidPlan(params.get('plan'));
  const [load, setLoad] = React.useState<LoadState>({ status: 'loading' });
  const [reloadKey, setReloadKey] = React.useState(0);
  const [isBusy, setIsBusy] = React.useState(false);
  const [isConfirming, setIsConfirming] = React.useState(returnedFromCheckout);
  const autoStarted = React.useRef(false);

  React.useEffect(() => {
    let isCancelled = false;
    billingApi
      .summary(workspaceId)
      .then((summary) => {
        if (!isCancelled) setLoad({ status: 'ready', summary });
      })
      .catch(() => {
        if (!isCancelled) setLoad({ status: 'error' });
      });
    return () => {
      isCancelled = true;
    };
  }, [workspaceId, reloadKey]);

  const plan = load.status === 'ready' ? load.summary.plan : null;

  const finishConfirming = React.useCallback(() => {
    setIsConfirming(false);
    router.replace(pathname);
  }, [pathname, router]);

  React.useEffect(() => {
    if (isConfirming && plan !== null && plan !== 'free') {
      finishConfirming();
      toast({
        title: 'Plan upgraded',
        description: 'Your new limits are active.',
        tone: 'success',
      });
    }
  }, [isConfirming, plan, finishConfirming, toast]);

  React.useEffect(() => {
    if (!isConfirming) return;
    let isStopped = false;
    let isFetching = false;
    const startedAt = Date.now();
    const timer = window.setInterval(async () => {
      if (isFetching || isStopped) return;
      if (Date.now() - startedAt > POLL_TIMEOUT_MS) {
        window.clearInterval(timer);
        finishConfirming();
        toast({
          title: 'Still confirming your upgrade',
          description: 'Stripe is taking longer than usual. Refresh this page in a moment.',
        });
        return;
      }
      isFetching = true;
      try {
        const summary = await billingApi.summary(workspaceId);
        if (!isStopped && summary.plan !== 'free') setLoad({ status: 'ready', summary });
      } catch {
        return;
      } finally {
        isFetching = false;
      }
    }, POLL_INTERVAL_MS);
    return () => {
      isStopped = true;
      window.clearInterval(timer);
    };
  }, [isConfirming, workspaceId, finishConfirming, toast]);

  const redirectTo = React.useCallback(
    async (start: () => Promise<{ url: string }>) => {
      setIsBusy(true);
      try {
        const { url } = await start();
        window.location.assign(url);
      } catch (cause) {
        toast({
          title: 'Billing is unavailable',
          description: describeBillingError(cause),
          tone: 'danger',
        });
        setIsBusy(false);
      }
    },
    [toast],
  );

  const upgrade = React.useCallback(
    (planCode: PaidPlanCode) => redirectTo(() => billingApi.checkout(workspaceId, planCode)),
    [redirectTo, workspaceId],
  );
  const openPortal = () => redirectTo(() => billingApi.portal(workspaceId));

  React.useEffect(() => {
    if (autoStarted.current || !requestedPlan || plan === null) return;
    autoStarted.current = true;
    router.replace(pathname);
    if (isOwner && plan === 'free') void upgrade(requestedPlan);
  }, [requestedPlan, isOwner, plan, pathname, router, upgrade]);

  if (load.status === 'loading') {
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (load.status === 'error') return <ErrorState onRetry={() => setReloadKey((key) => key + 1)} />;

  const { summary } = load;
  const badge = STATUS_BADGE[summary.status];
  return (
    <div className="flex flex-col gap-4">
      <p role="note" className="rounded-lg border border-border bg-highlight px-4 py-3 text-sm">
        Demo billing, Stripe test mode, use card 4242 4242 4242 4242. No real charges are made.
      </p>
      {isConfirming ? (
        <p
          role="status"
          className="rounded-lg border border-border bg-surface-sunken px-4 py-3 text-sm"
        >
          Confirming your upgrade with Stripe. This usually takes a few seconds.
        </p>
      ) : null}
      {summary.status === 'past_due' ? (
        <p
          role="alert"
          className="rounded-lg border border-danger/40 px-4 py-3 text-sm text-danger"
        >
          Your last payment failed. Update your payment method to keep your plan.
        </p>
      ) : null}
      <SettingsCard title="Plan">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 text-base font-semibold">
              {summary.planName} plan <Badge variant={badge.variant}>{badge.label}</Badge>
            </p>
            <p className="text-sm text-ink-muted">{describePlan(summary)}</p>
          </div>
          {isOwner ? (
            <div className="flex flex-wrap gap-2">
              {isPaid(summary) ? (
                <Button variant="secondary" disabled={isBusy} onClick={() => void openPortal()}>
                  Manage billing
                </Button>
              ) : (
                PAID_PLANS.map((paid) => (
                  <Button
                    key={paid.code}
                    variant={paid.code === 'pro' ? 'primary' : 'secondary'}
                    disabled={isBusy}
                    onClick={() => void upgrade(paid.code)}
                  >
                    Upgrade to {paid.name}
                  </Button>
                ))
              )}
            </div>
          ) : (
            <p className="text-sm text-ink-muted">Only the workspace owner can change billing.</p>
          )}
        </div>
      </SettingsCard>
      <SettingsCard title="Usage" description="Limits reset at the end of each period.">
        <ul className="flex flex-col gap-4">
          {usageRows(summary).map((row) => (
            <li key={row.key} className="flex flex-col gap-1.5">
              <p className="flex justify-between text-sm">
                <span>
                  {row.label} <span className="text-ink-muted">({row.period})</span>
                </span>
                <span className="font-mono">
                  {row.used} / {row.limit ?? 'unlimited'}
                </span>
              </p>
              {row.limit ? (
                <Progress value={usagePercent(row)} aria-label={`${row.label} used`} />
              ) : null}
            </li>
          ))}
        </ul>
      </SettingsCard>
    </div>
  );
}

function describePlan(summary: BillingSummaryDto): string {
  if (!isPaid(summary)) return 'Free forever. Upgrade when you need more seats and questions.';
  const price = `${formatPrice(summary.priceCents)} per month.`;
  if (!summary.currentPeriodEnd) return price;
  const date = formatDate(summary.currentPeriodEnd);
  return summary.cancelAtPeriodEnd ? `${price} Ends on ${date}.` : `${price} Renews on ${date}.`;
}

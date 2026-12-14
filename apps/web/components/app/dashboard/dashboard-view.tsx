'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { PIPELINE_STAGES } from '@noticelens/shared';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { StatTile } from '@/components/tl';
import { DeadlineChip } from '@/components/tl/deadline-chip';
import { TenderCard } from '@/components/app/tender-card';
import { useAppStore } from '@/components/app/app-store';
import { BlockSkeleton, PageHeader } from '@/components/app/page-header';
import { buttonVariants } from '@/components/ui/button';
import { formatRelative, stageLabel } from '@/lib/format';
import { useActiveProfile } from '@/components/app/profile/use-active-profile';
import { useTopMatches } from '@/components/app/tenders/use-feed';
import { getActivity } from '@/lib/mock/pipeline';
import { getTender } from '@/lib/mock/tenders';
import { daysUntil } from '@/lib/mock/util';
import { BILLING } from '@/lib/mock/workspace';

const TOP_MATCH_COUNT = 5;
const CLOSING_SOON_DAYS = 14;
const STRONG_SCORE = 80;

export function DashboardSkeleton() {
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <BlockSkeleton className="h-10 w-64" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <BlockSkeleton key={index} className="h-24" />
        ))}
      </div>
      <BlockSkeleton className="h-96" />
    </div>
  );
}

export function DashboardView() {
  const { state } = useAppStore();
  const { profile } = useActiveProfile();
  const top = useTopMatches(profile?.id ?? null);
  const open = top.data?.items ?? [];
  const newMatches = open.filter(
    (item) => item.match.status === 'new' && item.match.score >= STRONG_SCORE,
  );
  const topMatches = open.filter((item) => item.match.status !== 'saved').slice(0, TOP_MATCH_COUNT);
  const pipelineDeadlines = state.pipeline
    .filter((item) => item.stage !== 'won' && item.stage !== 'lost' && item.stage !== 'no-bid')
    .map((item) => ({ item, tender: getTender(item.tenderId) }))
    .flatMap(({ item, tender }) =>
      tender ? [{ item, tender, days: daysUntil(tender.deadline) }] : [],
    )
    .filter(({ days }) => days >= 0 && days <= 30)
    .sort((a, b) => a.days - b.days)
    .slice(0, 5);
  const closingSoon = pipelineDeadlines.filter(({ days }) => days <= CLOSING_SOON_DAYS).length;
  const won = state.pipeline.filter((item) => item.stage === 'won').length;
  const events = state.pipeline
    .slice(0, 2)
    .flatMap((item) => getActivity(item.tenderId).slice(0, 2));
  const usage = BILLING.usage.find((entry) => entry.label.startsWith('Ask'));

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description={
          profile
            ? `Matches for ${profile.name}. Updated from today's TED publications.`
            : 'Add a company profile to see matches.'
        }
        actions={
          <Link href="/app/tenders" className={buttonVariants({ variant: 'primary' })}>
            Browse all tenders <ArrowRight aria-hidden />
          </Link>
        }
      />
      <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile
          label="Strong new matches"
          value={String(newMatches.length)}
          hint="Score 80 or more"
        />
        <StatTile label="Closing in 14 days" value={String(closingSoon)} hint="In your pipeline" />
        <StatTile
          label="In pipeline"
          value={String(state.pipeline.length)}
          hint={`${PIPELINE_STAGES.length} stages`}
        />
        <StatTile label="Won" value={String(won)} hint="All time" />
      </dl>
      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-labelledby="top-matches" className="min-w-0">
          <h2 id="top-matches" className="mb-3 text-lg font-semibold">
            Top matches today
          </h2>
          {top.isPending && profile ? (
            <BlockSkeleton className="h-64" />
          ) : top.isError ? (
            <p className="text-sm text-ink-muted">We could not load your matches. Reload to try again.</p>
          ) : topMatches.length === 0 ? (
            <p className="text-sm text-ink-muted">
              No matches yet. New notices are matched to your profile every hour.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {topMatches.map((item) => (
                <TenderCard key={item.tender.id} item={item} />
              ))}
            </div>
          )}
        </section>
        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Deadlines</CardTitle>
            </CardHeader>
            <CardContent>
              {pipelineDeadlines.length === 0 ? (
                <p className="text-sm text-ink-muted">Nothing closes in the next 30 days.</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {pipelineDeadlines.map(({ item, tender, days }) => (
                    <li key={item.id} className="flex items-start justify-between gap-3">
                      <span className="min-w-0">
                        <Link
                          href={`/app/tenders/${tender.id}`}
                          className="block truncate text-sm font-medium hover:underline"
                        >
                          {tender.title}
                        </Link>
                        <span className="text-xs text-ink-muted">{stageLabel(item.stage)}</span>
                      </span>
                      <DeadlineChip daysLeft={days} />
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Team activity</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-col gap-3">
                {events.map((event) => (
                  <li key={event.id} className="text-sm">
                    <span className="font-medium">{event.actor.name}</span>{' '}
                    <span className="text-ink-muted">{event.text}</span>
                    <span className="block text-xs text-ink-muted">{formatRelative(event.at)}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
          {usage ? (
            <Card>
              <CardHeader>
                <CardTitle>Usage</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                <p className="text-sm text-ink-muted">
                  {usage.label} {usage.period}:{' '}
                  <span className="font-mono text-ink">{usage.used}</span> of{' '}
                  <span className="font-mono text-ink">{usage.limit}</span>
                </p>
                <Progress
                  value={Math.round((usage.used / (usage.limit ?? 1)) * 100)}
                  aria-label={`${usage.label} used`}
                />
                <Link href="/app/settings/billing" className="text-sm text-accent hover:underline">
                  View plan and usage
                </Link>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}

'use client';

import * as React from 'react';
import Link from 'next/link';
import { Bookmark, BookmarkCheck, EyeOff, Undo2 } from 'lucide-react';
import type { FeedItemDto } from '@noticelens/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CountryFlag } from '@/components/tl/country-flag';
import { CpvTag } from '@/components/tl/cpv-tag';
import { DeadlineChip } from '@/components/tl/deadline-chip';
import { ScoreBadge } from '@/components/tl/score-badge';
import { useSaveToPipeline, useSavedTenderIds } from '@/components/app/pipeline/use-pipeline';
import { useIsPartial } from '@/components/app/state/state-boundary';
import { useMatchActions } from '@/components/app/tenders/use-feed';
import { formatEurFull } from '@/lib/format';
import { daysLeft } from '@/lib/feed-params';
import { languageName } from '@/lib/mock/tenders';

const BREAKDOWN_LABELS = {
  semantic: 'Semantic similarity',
  cpv: 'CPV match',
  country: 'Country',
  value: 'Value in range',
  keywords: 'Keywords',
} as const;

interface TenderCardProps {
  item: FeedItemDto;
  isCompact?: boolean;
}

export function TenderCard({ item, isCompact = false }: TenderCardProps) {
  const { tender, match } = item;
  const savedIds = useSavedTenderIds();
  const save = useSaveToPipeline();
  const { setStatus } = useMatchActions();
  const isPartial = useIsPartial();
  const status = match.status;
  const remaining = daysLeft(tender.deadline);
  const isSaved = savedIds.has(tender.id);
  const isDismissed = status === 'dismissed';
  const isPending = tender.aiStatus === 'pending' || isPartial;
  const breakdown = (Object.keys(BREAKDOWN_LABELS) as (keyof typeof BREAKDOWN_LABELS)[]).map(
    (key) => ({
      label: BREAKDOWN_LABELS[key],
      value: match.breakdown[key],
    }),
  );

  return (
    <article
      aria-label={tender.title}
      className={`flex gap-4 rounded-lg border border-border bg-card p-4 ${isDismissed ? 'opacity-60' : ''}`}
    >
      <ScoreBadge score={match.score} breakdown={breakdown} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="text-base font-semibold">
            <Link
              href={`/app/tenders/${tender.id}`}
              className="rounded-sm hover:text-accent hover:underline"
            >
              {tender.title}
            </Link>
          </h3>
          {remaining === null ? null : <DeadlineChip daysLeft={remaining} />}
        </div>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-ink-muted">
          <span>{tender.buyer.name}</span>
          <CountryFlag code={tender.buyer.country} />
          <span className="font-mono text-xs">{formatEurFull(tender.valueEur)}</span>
          {tender.language !== 'en' ? (
            <span>Original language {languageName(tender.language)}</span>
          ) : null}
        </p>
        {isCompact ? null : (
          <p className="mt-2 text-base text-ink">
            {isPending || tender.summary === null ? (
              <span className="text-ink-muted italic">AI summary pending</span>
            ) : (
              tender.summary
            )}
          </p>
        )}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {tender.cpv.slice(0, 1).map((cpv) => (
              <CpvTag key={cpv.code} code={cpv.code} label={cpv.label} />
            ))}
            <Badge variant={match.aiChecked ? 'accent' : 'neutral'}>
              {match.aiChecked ? 'AI judged' : 'Feature score only'}
            </Badge>
            {status === 'new' ? <Badge variant="outline">New</Badge> : null}
          </div>
          <div className="flex items-center gap-1">
            {isSaved ? (
              <Button variant="ghost" size="sm" asChild>
                <Link href="/app/pipeline">
                  <BookmarkCheck aria-hidden /> In pipeline
                </Link>
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                disabled={save.isPending}
                onClick={() =>
                  save.mutate(
                    { tenderId: tender.id, profileId: match.profileId },
                    { onSuccess: () => setStatus(match.id, 'saved') },
                  )
                }
              >
                <Bookmark aria-hidden /> Save
                <span className="sr-only"> {tender.title} to pipeline</span>
              </Button>
            )}
            {isDismissed ? (
              <Button variant="ghost" size="sm" onClick={() => setStatus(match.id, 'seen')}>
                <Undo2 aria-hidden /> Undo<span className="sr-only"> dismiss {tender.title}</span>
              </Button>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setStatus(match.id, 'dismissed')}
              >
                <EyeOff aria-hidden /> Dismiss<span className="sr-only"> {tender.title}</span>
              </Button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

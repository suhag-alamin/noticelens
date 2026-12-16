'use client';

import * as React from 'react';
import type { BidAssistChoice, BidAssistPointDto, TenderDetailDto } from '@noticelens/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { AIBadge } from '@/components/tl';
import { CitationChip } from '@/components/tl/citation-chip';
import { PartialNotice, PlanLimitBanner } from '@/components/app/state/state-boundary';
import { isPlanLimitError, validateDecision } from '@/lib/detail-view';
import { useDetailActions } from './use-tender-detail';

const CHOICE_LABELS: Record<BidAssistChoice, string> = {
  bid: 'Bid',
  maybe: 'Maybe',
  no_bid: 'No bid',
};
const CHOICE_VARIANTS = { bid: 'success', maybe: 'warning', no_bid: 'danger' } as const;
const CHOICES: readonly BidAssistChoice[] = ['bid', 'maybe', 'no_bid'];

function Points({
  title,
  points,
  onOpenPassage,
}: {
  title: string;
  points: readonly BidAssistPointDto[];
  onOpenPassage: (passageId: string) => void;
}) {
  if (points.length === 0) return null;
  return (
    <div>
      <h3 className="mb-1 text-sm font-semibold">{title}</h3>
      <ul className="list-disc pl-5 text-base text-ink-muted">
        {points.map((point, index) => {
          const passageId = point.passageId;
          return (
            <li key={`${point.text}-${index}`}>
              {point.text}{' '}
              {passageId ? (
                <CitationChip
                  index={index + 1}
                  href={`#${passageId}`}
                  onClick={(event) => {
                    event.preventDefault();
                    onOpenPassage(passageId);
                  }}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

interface DecideTabProps {
  detail: TenderDetailDto;
  profileId: string | null;
  canWrite: boolean;
  onOpenPassage: (passageId: string) => void;
}

export function DecideTab({ detail, profileId, canWrite, onOpenPassage }: DecideTabProps) {
  const { bidAssist, decide } = useDetailActions(detail.tender.id, profileId);
  const assist = detail.bidAssist ?? detail.pipeline?.aiRecommendation ?? null;
  const [decision, setDecision] = React.useState<BidAssistChoice | null>(
    detail.pipeline?.decision ?? null,
  );
  const [reason, setReason] = React.useState(detail.pipeline?.decisionReason ?? '');
  const [error, setError] = React.useState<string | null>(null);
  const isWaiting = detail.bidAssistPending || (bidAssist.isSuccess && assist === null);

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    const problem = validateDecision(decision, reason);
    setError(problem);
    if (problem === null && decision !== null) decide.mutate({ decision, reason: reason.trim() });
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section
        aria-labelledby="assist-heading"
        className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="assist-heading" className="text-lg font-semibold">
            Bid or no-bid assistant
          </h2>
          <AIBadge label="AI suggestion" />
        </div>
        {isPlanLimitError(bidAssist.error) ? <PlanLimitBanner /> : null}
        {assist ? (
          <>
            <p className="flex items-center gap-2 text-base">
              AI suggestion:
              <Badge variant={CHOICE_VARIANTS[assist.choice]}>{CHOICE_LABELS[assist.choice]}</Badge>
            </p>
            <p className="text-base">{assist.rationale}</p>
            <Points title="Strengths" points={assist.strengths} onOpenPassage={onOpenPassage} />
            <Points title="Gaps" points={assist.gaps} onOpenPassage={onOpenPassage} />
            <Points title="Risks" points={assist.risks} onOpenPassage={onOpenPassage} />
            <p className="text-sm text-ink-muted">Estimated effort: {assist.effort}</p>
          </>
        ) : isWaiting ? (
          <PartialNotice>Recommendation pending</PartialNotice>
        ) : (
          <>
            <p className="text-sm text-ink-muted">
              Get a bid, maybe or no bid suggestion based on your profile, with sources from the
              notice. It is advice only and does not change your decision.
            </p>
            {canWrite && profileId ? (
              <Button
                className="self-start"
                disabled={bidAssist.isPending}
                onClick={() => bidAssist.mutate()}
              >
                Get AI suggestion
              </Button>
            ) : (
              <p className="text-sm text-ink-muted">
                {canWrite
                  ? 'Select a profile to get a suggestion.'
                  : 'Members can request a suggestion.'}
              </p>
            )}
            {bidAssist.isError && !isPlanLimitError(bidAssist.error) ? (
              <p role="alert" className="text-sm text-danger">
                The suggestion could not be requested. Try again.
              </p>
            ) : null}
          </>
        )}
      </section>
      <form
        onSubmit={save}
        aria-labelledby="decision-heading"
        className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4"
      >
        <h2 id="decision-heading" className="text-lg font-semibold">
          Your decision
        </h2>
        <fieldset className="flex flex-wrap gap-4" disabled={!canWrite}>
          <legend className="sr-only">Decision</legend>
          {CHOICES.map((choice) => (
            <label key={choice} className="flex min-h-11 items-center gap-2 text-base">
              <input
                type="radio"
                name="decision"
                value={choice}
                checked={decision === choice}
                onChange={() => setDecision(choice)}
                className="size-5 accent-accent"
              />
              {CHOICE_LABELS[choice]}
            </label>
          ))}
        </fieldset>
        <div className="flex flex-col gap-2">
          <Label htmlFor="decision-reason">Reason</Label>
          <Textarea
            id="decision-reason"
            rows={4}
            value={reason}
            disabled={!canWrite}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'decision-error' : undefined}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Why bid or not? Your team sees this in the activity log."
          />
          {error ? (
            <p id="decision-error" role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
        </div>
        <Button type="submit" className="self-start" disabled={!canWrite || decide.isPending}>
          Save decision
        </Button>
        {detail.pipeline ? null : (
          <p className="text-sm text-ink-muted">
            Saving a decision also adds this tender to your pipeline.
          </p>
        )}
      </form>
    </div>
  );
}

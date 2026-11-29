'use client';

import * as React from 'react';
import type { BidAssistDto, Decision } from '@tenderlens/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { AIBadge } from '@/components/tl';
import { PartialNotice, useIsPartial } from '@/components/app/state/state-boundary';
import { useAppStore } from '@/components/app/app-store';

const RECOMMENDATION_LABELS = { bid: 'Bid', maybe: 'Maybe', 'no-bid': 'No-bid' } as const;
const RECOMMENDATION_VARIANTS = { bid: 'success', maybe: 'warning', 'no-bid': 'danger' } as const;

const DECISIONS: readonly { value: Decision; label: string }[] = [
  { value: 'bid', label: 'Bid' },
  { value: 'no-bid', label: 'No-bid' },
  { value: 'undecided', label: 'Undecided' },
];

function BulletList({ title, items }: { title: string; items: readonly string[] }) {
  return (
    <div>
      <h3 className="mb-1 text-sm font-semibold">{title}</h3>
      <ul className="list-disc pl-5 text-base text-ink-muted">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

interface DecideTabProps {
  tenderId: string;
  assist: BidAssistDto;
  isPending: boolean;
}

export function DecideTab({ tenderId, assist, isPending }: DecideTabProps) {
  const { state, saveToPipeline, decide } = useAppStore();
  const { toast } = useToast();
  const isPartial = useIsPartial();
  const item = state.pipeline.find((entry) => entry.tenderId === tenderId);
  const [decision, setDecision] = React.useState<Decision>(item?.decision ?? 'undecided');
  const [reason, setReason] = React.useState(item?.decisionReason ?? '');
  const [error, setError] = React.useState<string | null>(null);

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (decision !== 'undecided' && reason.trim().length < 5) {
      setError('Add a short reason so your team can follow the decision.');
      return;
    }
    setError(null);
    if (!item) saveToPipeline(tenderId);
    decide(`pi-${tenderId}`, decision, reason.trim());
    toast({ title: 'Decision recorded', tone: 'success' });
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
          <AIBadge />
        </div>
        {isPending || isPartial ? (
          <PartialNotice>Recommendation pending</PartialNotice>
        ) : (
          <>
            <p className="flex items-center gap-2 text-base">
              Suggested:
              <Badge variant={RECOMMENDATION_VARIANTS[assist.recommendation]}>
                {RECOMMENDATION_LABELS[assist.recommendation]}
              </Badge>
            </p>
            <BulletList title="Strengths" items={assist.strengths} />
            <BulletList title="Gaps" items={assist.gaps} />
            <BulletList title="Risks" items={assist.risks} />
            <p className="text-sm text-ink-muted">Estimated effort: {assist.effort}</p>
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
        <fieldset className="flex flex-wrap gap-4">
          <legend className="sr-only">Decision</legend>
          {DECISIONS.map((option) => (
            <label key={option.value} className="flex min-h-11 items-center gap-2 text-base">
              <input
                type="radio"
                name="decision"
                value={option.value}
                checked={decision === option.value}
                onChange={() => setDecision(option.value)}
                className="size-5 accent-accent"
              />
              {option.label}
            </label>
          ))}
        </fieldset>
        <div className="flex flex-col gap-2">
          <Label htmlFor="decision-reason">Reason</Label>
          <Textarea
            id="decision-reason"
            rows={4}
            value={reason}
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
        <Button type="submit" className="self-start">
          Save decision
        </Button>
        {item ? null : (
          <p className="text-sm text-ink-muted">
            Saving a decision also adds this tender to your pipeline.
          </p>
        )}
      </form>
    </div>
  );
}

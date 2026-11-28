import * as React from 'react';
import { CountryFlag } from '@/components/tl/country-flag';
import { DeadlineChip } from '@/components/tl/deadline-chip';
import { ScoreBadge } from '@/components/tl/score-badge';
import { formatEur, type SampleTender } from '@/lib/sample-tenders';

interface TenderRowProps {
  tender: SampleTender;
}

export function TenderRow({ tender }: TenderRowProps) {
  return (
    <div className="flex items-center gap-4 px-5 py-3.5">
      <ScoreBadge score={tender.score} />
      <div className="min-w-0 flex-1">
        <p className="text-base font-semibold">{tender.title}</p>
        <p className="flex flex-wrap items-center gap-x-2 text-sm text-ink-muted">
          <span>{tender.buyer}</span>
          <CountryFlag code={tender.country} />
          <span className="font-mono text-xs">{formatEur(tender.valueEur)}</span>
        </p>
      </div>
      <DeadlineChip daysLeft={tender.daysLeft} className="hidden sm:inline-flex" />
    </div>
  );
}

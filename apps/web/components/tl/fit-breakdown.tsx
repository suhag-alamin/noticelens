import * as React from 'react';
import { cn } from '@/lib/utils';
import { getScoreBand, type ScoreBand, type ScoreBreakdownItem } from './score-badge';

const barClasses: Record<ScoreBand, string> = {
  high: 'bg-score-high',
  mid: 'bg-score-mid',
  low: 'bg-score-low',
};

interface FitBreakdownProps {
  items: readonly ScoreBreakdownItem[];
  className?: string;
}

export function FitBreakdown({ items, className }: FitBreakdownProps) {
  return (
    <ul className={cn('flex flex-col gap-3', className)} aria-label="Fit score breakdown">
      {items.map((item) => {
        const value = Math.max(0, Math.min(100, item.value));
        return (
          <li
            key={item.label}
            className="grid grid-cols-[8.5rem_1fr_2.5rem] items-center gap-3 text-sm"
          >
            <span className="text-ink-muted">{item.label}</span>
            <span className="h-2 overflow-hidden rounded-pill bg-surface-sunken" aria-hidden>
              <span
                className={cn('block h-full rounded-pill', barClasses[getScoreBand(value)])}
                style={{ width: `${value}%` }}
              />
            </span>
            <span className="text-right font-mono text-ink">{value}</span>
          </li>
        );
      })}
    </ul>
  );
}

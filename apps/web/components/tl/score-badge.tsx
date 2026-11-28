import * as React from 'react';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export type ScoreBand = 'high' | 'mid' | 'low';

export const HIGH_SCORE_MIN = 80;
export const MID_SCORE_MIN = 50;

export function getScoreBand(score: number): ScoreBand {
  if (score >= HIGH_SCORE_MIN) return 'high';
  if (score >= MID_SCORE_MIN) return 'mid';
  return 'low';
}

const bandClasses: Record<ScoreBand, string> = {
  high: 'bg-score-high/10 text-score-high',
  mid: 'bg-score-mid/10 text-score-mid',
  low: 'bg-score-low/10 text-score-low',
};

const bandLabels: Record<ScoreBand, string> = {
  high: 'Strong fit',
  mid: 'Possible fit',
  low: 'Weak fit',
};

export interface ScoreBreakdownItem {
  label: string;
  value: number;
}

interface ScoreBadgeProps {
  score: number;
  size?: 'md' | 'lg';
  breakdown?: readonly ScoreBreakdownItem[];
  className?: string;
}

export function ScoreBadge({ score, size = 'md', breakdown, className }: ScoreBadgeProps) {
  const rounded = Math.max(0, Math.min(100, Math.round(score)));
  const band = getScoreBand(rounded);

  const badge = (
    <span
      role="img"
      aria-label={`Fit score ${rounded} out of 100, ${bandLabels[band].toLowerCase()}`}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-pill font-mono font-semibold',
        size === 'md' ? 'size-11 text-base' : 'size-16 text-xl',
        bandClasses[band],
        className,
      )}
    >
      {rounded}
    </span>
  );

  if (!breakdown?.length) return badge;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" className="rounded-pill">
          {badge}
        </button>
      </TooltipTrigger>
      <TooltipContent>
        <p className="mb-1 font-medium">{bandLabels[band]}</p>
        <ul className="flex flex-col gap-0.5">
          {breakdown.map((item) => (
            <li key={item.label} className="flex justify-between gap-6">
              <span>{item.label}</span>
              <span className="font-mono">{item.value}</span>
            </li>
          ))}
        </ul>
      </TooltipContent>
    </Tooltip>
  );
}

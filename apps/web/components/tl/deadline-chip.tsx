import * as React from 'react';
import { cn } from '@/lib/utils';

export const URGENT_DAYS = 3;

export function formatDaysLeft(daysLeft: number): string {
  if (daysLeft < 0) return 'Closed';
  if (daysLeft === 0) return 'Closes today';
  return daysLeft === 1 ? '1 day left' : `${daysLeft} days left`;
}

interface DeadlineChipProps {
  daysLeft: number;
  className?: string;
}

export function DeadlineChip({ daysLeft, className }: DeadlineChipProps) {
  const isUrgent = daysLeft >= 0 && daysLeft < URGENT_DAYS;
  const isClosed = daysLeft < 0;
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-pill px-2.5 py-0.5 font-mono text-xs whitespace-nowrap',
        isUrgent && 'bg-danger/10 font-semibold text-danger',
        isClosed && 'bg-surface-sunken text-ink-muted line-through',
        !isUrgent && !isClosed && 'bg-surface-sunken text-ink',
        className,
      )}
    >
      {formatDaysLeft(daysLeft)}
    </span>
  );
}

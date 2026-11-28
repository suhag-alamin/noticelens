import * as React from 'react';
import { cn } from '@/lib/utils';

interface StatTileProps {
  label: string;
  value: string;
  hint?: string;
  isSample?: boolean;
  className?: string;
}

export function StatTile({ label, value, hint, isSample = false, className }: StatTileProps) {
  return (
    <div className={cn('flex flex-col gap-1 rounded-lg bg-surface-sunken p-4', className)}>
      <dt className="text-sm text-ink-muted">
        {label}
        {isSample ? <span className="ml-2 text-xs font-medium text-warning">sample</span> : null}
      </dt>
      <dd className="font-mono text-xl font-semibold text-ink">{value}</dd>
      {hint ? <dd className="text-xs text-ink-muted">{hint}</dd> : null}
    </div>
  );
}

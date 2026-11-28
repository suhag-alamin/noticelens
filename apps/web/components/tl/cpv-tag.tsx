import * as React from 'react';
import { cn } from '@/lib/utils';

interface CpvTagProps {
  code: string;
  label?: string;
  className?: string;
}

export function CpvTag({ code, label, className }: CpvTagProps) {
  return (
    <span
      title={label}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-sm border border-border bg-surface-raised px-2 py-0.5 text-xs text-ink-muted',
        className,
      )}
    >
      <span className="font-mono text-ink">{code}</span>
      {label ? <span>{label}</span> : null}
    </span>
  );
}

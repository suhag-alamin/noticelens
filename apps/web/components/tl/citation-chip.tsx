import * as React from 'react';
import { cn } from '@/lib/utils';

interface CitationChipProps extends Omit<React.ComponentProps<'a'>, 'children'> {
  index: number;
}

export function CitationChip({
  index,
  className,
  href = `#source-${index}`,
  ...props
}: CitationChipProps) {
  return (
    <a
      href={href}
      aria-label={`Source ${index}`}
      className={cn(
        'inline-flex min-w-6 items-center justify-center rounded-sm bg-accent-soft px-1.5 py-0.5 align-baseline font-mono text-xs font-medium text-accent hover:bg-highlight hover:text-ink',
        className,
      )}
      {...props}
    >
      [{index}]
    </a>
  );
}

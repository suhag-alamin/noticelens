import * as React from 'react';
import { Info, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

interface AIBadgeProps {
  label?: string;
  hint?: string;
  className?: string;
}

export function AIBadge({
  label = 'AI suggestion',
  hint = 'Generated from the notice text. Check the cited source before you rely on it.',
  className,
}: AIBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-pill bg-accent-soft px-2.5 py-0.5 text-xs font-medium text-accent',
        className,
      )}
    >
      <Sparkles className="size-3" aria-hidden />
      {label}
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label="About AI suggestions"
            className="-mr-1 rounded-pill p-1"
          >
            <Info className="size-3" aria-hidden />
          </button>
        </TooltipTrigger>
        <TooltipContent>{hint}</TooltipContent>
      </Tooltip>
    </span>
  );
}

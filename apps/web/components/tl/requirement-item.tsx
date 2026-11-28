import * as React from 'react';
import { CircleAlert, CircleCheck, CircleHelp } from 'lucide-react';
import { cn } from '@/lib/utils';
import { CitationChip } from './citation-chip';

export type RequirementStatus = 'met' | 'unclear' | 'not-met';

const statusConfig = {
  met: { label: 'Met', Icon: CircleCheck, className: 'text-success' },
  unclear: { label: 'Unclear', Icon: CircleHelp, className: 'text-warning' },
  'not-met': { label: 'Not met', Icon: CircleAlert, className: 'text-danger' },
} as const;

interface RequirementItemProps {
  status: RequirementStatus;
  requirement: string;
  source?: string;
  citation?: number;
  onCitationClick?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
  className?: string;
}

export function RequirementItem({
  status,
  requirement,
  source,
  citation,
  onCitationClick,
  className,
}: RequirementItemProps) {
  const { label, Icon, className: statusClass } = statusConfig[status];
  return (
    <li
      className={cn(
        'flex items-start gap-3 rounded-lg border border-border bg-card p-4',
        className,
      )}
    >
      <Icon className={cn('mt-0.5 size-5 shrink-0', statusClass)} aria-hidden />
      <div className="flex flex-col gap-1">
        <p className="text-base">
          <span className="sr-only">{label}: </span>
          {requirement}
          {citation ? (
            <CitationChip
              index={citation}
              className="ml-2"
              {...(onCitationClick ? { onClick: onCitationClick } : {})}
            />
          ) : null}
        </p>
        {source ? <blockquote className="text-sm text-ink-muted">{source}</blockquote> : null}
      </div>
    </li>
  );
}

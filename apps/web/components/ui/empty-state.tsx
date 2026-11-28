import * as React from 'react';
import { cn } from '@/lib/utils';
import { Logo } from '@/components/brand/logo';

interface EmptyStateProps extends Omit<React.ComponentProps<'div'>, 'title'> {
  title: string;
  description: string;
  action?: React.ReactNode;
}

export function EmptyState({ title, description, action, className, ...props }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-3 rounded-lg border border-dashed border-border-strong bg-surface-raised px-6 py-12 text-center',
        className,
      )}
      {...props}
    >
      <Logo variant="mark" size={40} decorative className="opacity-60" />
      <h3 className="text-lg font-semibold">{title}</h3>
      <p className="max-w-sm text-base text-ink-muted">{description}</p>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

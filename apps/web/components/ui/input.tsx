import * as React from 'react';
import { cn } from '@/lib/utils';

export const fieldClasses =
  'w-full rounded border border-input bg-surface-raised px-3 text-base text-ink placeholder:text-ink-muted transition-colors disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-danger';

export function Input({ className, type = 'text', ...props }: React.ComponentProps<'input'>) {
  return <input type={type} className={cn(fieldClasses, 'h-11', className)} {...props} />;
}

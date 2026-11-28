import * as React from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface StepperStep {
  label: string;
  description?: string;
}

interface StepperProps extends React.ComponentProps<'ol'> {
  steps: readonly StepperStep[];
  current: number;
}

export function Stepper({ steps, current, className, ...props }: StepperProps) {
  return (
    <ol className={cn('flex flex-col gap-4 sm:flex-row sm:gap-2', className)} {...props}>
      {steps.map((step, index) => {
        const isDone = index < current;
        const isCurrent = index === current;
        return (
          <li
            key={step.label}
            aria-current={isCurrent ? 'step' : undefined}
            className="flex flex-1 items-start gap-3 sm:flex-col sm:gap-2"
          >
            <span
              className={cn(
                'flex size-8 shrink-0 items-center justify-center rounded-pill border text-sm font-semibold',
                isDone && 'border-accent bg-accent text-accent-ink',
                isCurrent && 'border-accent bg-accent-soft text-accent',
                !isDone && !isCurrent && 'border-border-strong text-ink-muted',
              )}
            >
              {isDone ? <Check className="size-4" aria-hidden /> : index + 1}
              {isDone ? <span className="sr-only">Completed</span> : null}
            </span>
            <span className="flex flex-col">
              <span
                className={cn('text-base font-medium', !isDone && !isCurrent && 'text-ink-muted')}
              >
                {step.label}
              </span>
              {step.description ? (
                <span className="text-sm text-ink-muted">{step.description}</span>
              ) : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

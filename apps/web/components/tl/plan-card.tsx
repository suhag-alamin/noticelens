import * as React from 'react';
import Link from 'next/link';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';

export interface Plan {
  name: string;
  price: string;
  period: string;
  blurb: string;
  features: readonly string[];
  cta: string;
  href: string;
  badge?: string;
}

interface PlanCardProps {
  plan: Plan;
  isHighlighted?: boolean;
}

export function PlanCard({ plan, isHighlighted = false }: PlanCardProps) {
  return (
    <section
      aria-labelledby={`plan-${plan.name}`}
      className={cn(
        'flex flex-col gap-6 rounded-lg bg-card p-6',
        isHighlighted ? 'border-2 border-accent' : 'border border-border',
      )}
    >
      <header className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h3 id={`plan-${plan.name}`} className="text-lg font-semibold">
            {plan.name}
          </h3>
          {plan.badge ? <Badge variant="accent">{plan.badge}</Badge> : null}
        </div>
        <p className="flex items-baseline gap-2">
          <span className="text-2xl font-semibold">{plan.price}</span>
          <span className="text-sm text-ink-muted">{plan.period}</span>
        </p>
        <p className="min-h-12 text-base text-ink-muted">{plan.blurb}</p>
      </header>
      <Link
        href={plan.href}
        className={cn(
          buttonVariants({ variant: isHighlighted ? 'primary' : 'secondary' }),
          'w-full',
        )}
      >
        {plan.cta}
      </Link>
      <ul className="flex flex-col gap-2.5">
        {plan.features.map((feature) => (
          <li key={feature} className="flex items-start gap-2.5 text-base">
            <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
            {feature}
          </li>
        ))}
      </ul>
    </section>
  );
}

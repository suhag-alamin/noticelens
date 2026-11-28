import * as React from 'react';
import { cn } from '@/lib/utils';

export const SECTION_WIDTH = 'mx-auto w-full max-w-[1200px] px-4 sm:px-6';

interface SectionProps extends React.ComponentProps<'section'> {
  heading?: string;
  headingId?: string;
  intro?: string;
}

export function Section({
  heading,
  headingId,
  intro,
  className,
  children,
  ...props
}: SectionProps) {
  return (
    <section
      aria-labelledby={heading ? headingId : undefined}
      className={cn(SECTION_WIDTH, 'py-12 md:py-24', className)}
      {...props}
    >
      {heading ? (
        <div className="mb-8 flex max-w-2xl flex-col gap-2 md:mb-10">
          <h2 id={headingId} className="text-xl font-semibold md:text-2xl">
            {heading}
          </h2>
          {intro ? <p className="text-md text-ink-muted">{intro}</p> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

interface PageHeaderProps {
  title: string;
  intro: string;
  align?: 'left' | 'center';
  eyebrow?: string;
  children?: React.ReactNode;
}

export function PageHeader({ title, intro, align = 'left', eyebrow, children }: PageHeaderProps) {
  return (
    <header
      className={cn(
        SECTION_WIDTH,
        'flex flex-col gap-4 pt-12 pb-8 md:pt-20 md:pb-12',
        align === 'center' && 'items-center text-center',
      )}
    >
      {eyebrow ? <p className="text-sm font-medium text-accent">{eyebrow}</p> : null}
      <h1 className="max-w-3xl text-2xl font-semibold md:text-3xl">{title}</h1>
      <p className="max-w-2xl text-md text-ink-muted">{intro}</p>
      {children}
    </header>
  );
}

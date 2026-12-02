import * as React from 'react';
import Link from 'next/link';
import { Logo } from '@/components/brand/logo';
import { Card } from '@/components/ui/card';

export function AuthSplit({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <main id="main" className="flex flex-col justify-between gap-8 px-4 py-8 sm:px-10">
        <Link href="/" aria-label="NoticeLens home" className="w-fit rounded-sm">
          <Logo variant="lockup" size={32} />
        </Link>
        <div className="mx-auto w-full max-w-sm">{children}</div>
        <p className="text-xs text-ink-muted">
          <Link href="/legal/privacy" className="underline underline-offset-4">
            Privacy
          </Link>{' '}
          ·{' '}
          <Link href="/legal/terms" className="underline underline-offset-4">
            Terms
          </Link>
        </p>
      </main>
      <aside
        aria-label="About NoticeLens"
        className="hidden flex-col justify-center gap-6 bg-ink p-12 text-surface-raised lg:flex"
      >
        <h2 className="max-w-md text-2xl font-semibold">
          Find the EU contracts you can actually win.
        </h2>
        <p className="max-w-md text-md text-surface-raised/80">
          New TED notices are matched to your company profile every hour, translated, summarised and
          checked against your requirements.
        </p>
        <figure className="max-w-md rounded-lg border border-surface-raised/20 p-5">
          <p className="font-mono text-3xl font-semibold">F1 0.81</p>
          <figcaption className="mt-2 text-sm text-surface-raised/80">
            Match quality on 600 hand-labeled notice and profile pairs.{' '}
            <Link href="/quality" className="underline underline-offset-4">
              See the method
            </Link>
          </figcaption>
        </figure>
      </aside>
    </div>
  );
}

export function AuthCentered({ children }: { children: React.ReactNode }) {
  return (
    <main
      id="main"
      className="flex min-h-dvh flex-col items-center justify-center gap-6 px-4 py-10"
    >
      <Link href="/" aria-label="NoticeLens home" className="rounded-sm">
        <Logo variant="lockup" size={32} />
      </Link>
      <Card className="w-full max-w-md p-6 sm:p-8">{children}</Card>
    </main>
  );
}

export function AuthHeading({
  title,
  description,
}: {
  title: string;
  description?: React.ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-col gap-1.5">
      <h1 className="text-xl font-semibold">{title}</h1>
      {description ? <p className="text-base text-ink-muted">{description}</p> : null}
    </header>
  );
}

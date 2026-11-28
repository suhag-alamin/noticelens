import type { Metadata } from 'next';
import Link from 'next/link';
import { Check } from 'lucide-react';
import { Faq, type FaqItem } from '@/components/marketing/faq';
import { JsonLd } from '@/components/marketing/json-ld';
import { Section, SECTION_WIDTH } from '@/components/marketing/section';
import { TenderRow } from '@/components/marketing/tender-row';
import { PLANS } from '@/components/marketing/plans';
import { PlanCard } from '@/components/tl/plan-card';
import { StatTile } from '@/components/tl/stat-tile';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { SAMPLE_TENDERS } from '@/lib/sample-tenders';
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from '@/lib/site';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  alternates: { canonical: '/' },
};

const STEPS = [
  {
    title: 'Describe your company',
    body: 'Upload a capability statement or paste a description. We extract your services, sectors and certifications, and you edit the result.',
  },
  {
    title: 'Get matched every day',
    body: 'New notices are translated, summarized and scored against your profile within the hour they are published.',
  },
  {
    title: 'Decide with evidence',
    body: 'Check requirements, ask questions about the notice, and record a bid or no-bid decision with your team.',
  },
] as const;

const FEATURES = [
  {
    title: 'Matching that explains itself',
    body: 'A fit score from 0 to 100 with the reasons and the sentences behind them.',
  },
  {
    title: 'Any language, in English',
    body: 'Notices in German, French, Polish and 21 more, translated with numbers and dates checked.',
  },
  {
    title: 'Requirements checklist',
    body: 'Each requirement marked met, unclear or not met against your profile.',
  },
  {
    title: 'Ask this tender',
    body: 'Chat with the notice. Answers cite the passage, or say the notice does not cover it.',
  },
  {
    title: 'Team pipeline',
    body: 'A board from Watching to Won, with owners, deadlines, comments and mentions.',
  },
  {
    title: 'Daily digest',
    body: 'One email at the time you choose, only when there is something new above your threshold.',
  },
] as const;

const FAQ_ITEMS: readonly FaqItem[] = [
  {
    question: 'Where does the data come from?',
    answer:
      'From TED, the official EU procurement journal. We read published notices through the TED Search API and link every tender back to its TED page.',
  },
  {
    question: 'Can I trust the AI summaries?',
    answer:
      'Every AI claim is labelled and links to the sentence it came from. When the notice does not say something, the answer says so instead of guessing. We also measure matching quality on hand-labeled notices and publish the results.',
  },
  {
    question: 'Which countries are covered?',
    answer:
      'All EU and EEA countries. At launch we cover IT services, software, business services, and architecture and engineering, for notices from the last 90 days.',
  },
  {
    question: 'Is billing real?',
    answer:
      'Not yet. Billing runs in Stripe test mode, so you can try every plan with a test card and no money moves.',
  },
];

const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${SITE_URL}/#organization`,
      name: SITE_NAME,
      url: SITE_URL,
      logo: `${SITE_URL}/brand/mark.svg`,
    },
    {
      '@type': 'SoftwareApplication',
      '@id': `${SITE_URL}/#software`,
      name: SITE_NAME,
      description: SITE_DESCRIPTION,
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      offers: [
        { '@type': 'Offer', name: 'Free', price: '0', priceCurrency: 'EUR' },
        { '@type': 'Offer', name: 'Pro', price: '29', priceCurrency: 'EUR' },
        { '@type': 'Offer', name: 'Team', price: '79', priceCurrency: 'EUR' },
      ],
      publisher: { '@id': `${SITE_URL}/#organization` },
    },
  ],
};

export default function HomePage() {
  return (
    <>
      <JsonLd data={jsonLd} />

      <section aria-labelledby="hero-heading" className={cn(SECTION_WIDTH, 'py-12 md:py-20')}>
        <div className="grid items-center gap-10 lg:grid-cols-[1fr_1fr] lg:gap-16">
          <div className="flex flex-col items-start gap-6">
            <Badge variant="accent" className="px-3 py-1">
              Built on official EU procurement data (TED)
            </Badge>
            <h1 id="hero-heading" className="text-2xl font-bold sm:text-3xl">
              Find the EU contracts you can actually win.
            </h1>
            <p className="max-w-xl text-md text-ink-muted">
              TenderLens reads every new public tender across Europe, in every language, and shows
              your team the ones that fit. Plain English summaries, a requirements checklist, and a
              bid or no-bid suggestion with sources.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/signup" className={buttonVariants({ size: 'lg' })}>
                Start free
              </Link>
              <Link
                href="/explore"
                className={buttonVariants({ variant: 'secondary', size: 'lg' })}
              >
                Explore live tenders
              </Link>
            </div>
            <p className="text-sm text-ink-muted">
              No credit card. Demo billing runs in Stripe test mode.
            </p>
          </div>

          <figure
            aria-labelledby="hero-figure-caption"
            className="overflow-hidden rounded-lg border border-border bg-card shadow-overlay"
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-3.5 text-sm">
              <span className="font-semibold">Today&apos;s matches</span>
              <span className="text-ink-muted">Profile: Web development</span>
            </div>
            <ul className="divide-y divide-border">
              {SAMPLE_TENDERS.slice(0, 4).map((tender) => (
                <li key={tender.id}>
                  <TenderRow tender={tender} />
                </li>
              ))}
            </ul>
            <figcaption
              id="hero-figure-caption"
              className="border-t border-border px-5 py-3 text-xs text-ink-muted"
            >
              Sample rows for illustration. Live data comes from the TED Search API.
            </figcaption>
          </figure>
        </div>
      </section>

      <section
        aria-label="Data coverage"
        className="bg-ink text-surface-raised dark:bg-surface-sunken dark:text-ink"
      >
        <ul
          className={cn(
            SECTION_WIDTH,
            'flex flex-col gap-2 py-5 text-sm sm:flex-row sm:items-center sm:justify-between',
          )}
        >
          <li className="flex items-center gap-2.5">
            <span className="size-2 rounded-pill bg-success" aria-hidden />
            <span className="font-mono">1,284</span> tenders ingested today from TED
            <span className="text-xs opacity-70">(sample count)</span>
          </li>
          <li>24 languages translated to English</li>
          <li>Updated every hour</li>
        </ul>
      </section>

      <Section heading="How it works" headingId="how-heading">
        <ol className="grid gap-6 md:grid-cols-3">
          {STEPS.map((step, index) => (
            <li
              key={step.title}
              className="flex flex-col gap-3 rounded-lg border border-border bg-card p-7"
            >
              <span className="font-mono text-sm text-accent">
                {String(index + 1).padStart(2, '0')}
              </span>
              <h3 className="text-lg font-semibold">{step.title}</h3>
              <p className="text-base text-ink-muted">{step.body}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section
        heading="Everything a bid team needs"
        headingId="features-heading"
        intro="Every AI claim links to the sentence it came from."
        className="pt-0 md:pt-0"
      >
        <ul className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <li
              key={feature.title}
              className="flex flex-col gap-2 rounded-lg border border-border bg-card p-6"
            >
              <span className="mb-2 flex size-10 items-center justify-center rounded bg-accent-soft text-accent">
                <Check className="size-4" aria-hidden />
              </span>
              <h3 className="text-md font-semibold">{feature.title}</h3>
              <p className="text-base text-ink-muted">{feature.body}</p>
            </li>
          ))}
        </ul>
      </Section>

      <section aria-labelledby="quality-heading" className={cn(SECTION_WIDTH, 'pb-12 md:pb-24')}>
        <div className="grid gap-8 rounded-lg border border-border bg-card p-6 md:p-8 lg:grid-cols-[1.1fr_1fr] lg:items-center">
          <div className="flex flex-col gap-4">
            <p className="font-mono text-xs tracking-wider text-ink-muted uppercase">
              Measured, not claimed
            </p>
            <h2 id="quality-heading" className="text-xl font-semibold md:text-2xl">
              200 real notices. 600 hand-written labels.
            </h2>
            <p className="text-base text-ink-muted">
              We test matching against real TED notices labeled by hand for three company profiles,
              and rerun the test on every change.
            </p>
            <Link
              href="/quality"
              className="text-base font-medium text-accent underline underline-offset-4 hover:text-accent-hover"
            >
              See the method and every result
            </Link>
          </div>
          <dl className="grid gap-3 sm:grid-cols-3">
            <StatTile label="Match precision" value="[P]" isSample />
            <StatTile label="Match recall" value="[R]" isSample />
            <StatTile label="Summary accuracy" value="[S]" isSample />
          </dl>
        </div>
      </section>

      <Section
        heading="Simple plans for bid teams"
        headingId="pricing-teaser-heading"
        intro="Start free with one company profile. Upgrade when your team needs more profiles, seats and AI questions."
        className="pt-0 md:pt-0"
      >
        <div className="grid gap-5 lg:grid-cols-3">
          {PLANS.map((plan) => (
            <PlanCard key={plan.name} plan={plan} isHighlighted={plan.name === 'Pro'} />
          ))}
        </div>
        <p className="mt-6 text-sm text-ink-muted">
          Demo billing: Stripe test mode, no real charges.{' '}
          <Link href="/pricing" className="text-accent underline underline-offset-4">
            Compare plans
          </Link>
        </p>
      </Section>

      <section aria-labelledby="faq-heading" className={cn(SECTION_WIDTH, 'pb-16 md:pb-28')}>
        <div className="grid gap-8 lg:grid-cols-[1fr_2fr]">
          <div className="flex flex-col gap-2">
            <h2 id="faq-heading" className="text-xl font-semibold md:text-2xl">
              Questions
            </h2>
            <p className="text-base text-ink-muted">
              Plans start free.{' '}
              <Link href="/pricing" className="text-accent underline underline-offset-4">
                Compare plans
              </Link>
              .
            </p>
          </div>
          <Faq items={FAQ_ITEMS} />
        </div>
      </section>
    </>
  );
}

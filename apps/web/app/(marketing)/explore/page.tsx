import Link from 'next/link';
import { PageHeader, Section } from '@/components/marketing/section';
import { CountryFlag } from '@/components/tl/country-flag';
import { CpvTag } from '@/components/tl/cpv-tag';
import { DeadlineChip } from '@/components/tl/deadline-chip';
import { AIBadge } from '@/components/tl/ai-badge';
import { ScoreBadge } from '@/components/tl/score-badge';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { formatEur, SAMPLE_TENDERS } from '@/lib/sample-tenders';
import { pageMetadata } from '@/lib/seo';

export const metadata = pageMetadata(
  'Explore tenders',
  'Browse recent IT services tenders from TED with plain English summaries, without signing up. The list on this page is sample data until the live feed is connected.',
  '/explore',
);

export default function ExplorePage() {
  return (
    <>
      <PageHeader
        title="Explore recent tenders"
        intro="The newest IT services tenders from TED, summarized in plain English. Open one to see the full fit analysis in your workspace."
      >
        <Badge variant="warning">
          Sample data for 5 tenders. The live list shows the 20 newest.
        </Badge>
      </PageHeader>

      <Section aria-label="Tenders" className="pt-0 md:pt-0">
        <ul className="flex flex-col gap-4">
          {SAMPLE_TENDERS.map((tender) => (
            <li key={tender.id}>
              <article
                aria-labelledby={`${tender.id}-title`}
                className="flex flex-col gap-4 rounded-lg border border-border bg-card p-5 md:flex-row md:items-start md:p-6"
              >
                <ScoreBadge score={tender.score} size="lg" />
                <div className="flex min-w-0 flex-1 flex-col gap-3">
                  <div className="flex flex-col gap-1">
                    <h2 id={`${tender.id}-title`} className="text-md font-semibold">
                      <Link
                        href={`/signup?tender=${tender.id}`}
                        className="rounded-sm hover:text-accent hover:underline hover:underline-offset-4"
                      >
                        {tender.title}
                      </Link>
                    </h2>
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
                      <span>{tender.buyer}</span>
                      <CountryFlag code={tender.country} />
                      <span className="font-mono text-xs">{formatEur(tender.valueEur)}</span>
                      <span>{tender.procedure}</span>
                    </p>
                  </div>
                  <p className="text-base text-ink-muted">{tender.summary}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <AIBadge label="AI summary" />
                    {tender.cpv.map((cpv) => (
                      <CpvTag key={cpv.code} code={cpv.code} label={cpv.label} />
                    ))}
                  </div>
                </div>
                <DeadlineChip daysLeft={tender.daysLeft} className="self-start" />
              </article>
            </li>
          ))}
        </ul>

        <div className="mt-10 flex flex-col items-start gap-4 rounded-lg border border-border bg-accent-soft p-6 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-lg font-semibold">See how each one fits your company</h2>
            <p className="text-base text-ink-muted">
              Scores on this page are for a sample profile. Create a free workspace to match tenders
              to yours.
            </p>
          </div>
          <Link href="/signup" className={buttonVariants({ size: 'lg' })}>
            Start free
          </Link>
        </div>
      </Section>
    </>
  );
}

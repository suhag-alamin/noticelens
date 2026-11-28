import Link from 'next/link';
import { PageHeader, SECTION_WIDTH } from '@/components/marketing/section';
import { FitBreakdown } from '@/components/tl/fit-breakdown';
import { RequirementItem } from '@/components/tl/requirement-item';
import { CitationChip } from '@/components/tl/citation-chip';
import { AIBadge } from '@/components/tl/ai-badge';
import { ScoreBadge } from '@/components/tl/score-badge';
import { DeadlineChip } from '@/components/tl/deadline-chip';
import { buttonVariants } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { pageMetadata } from '@/lib/seo';
import { cn } from '@/lib/utils';

export const metadata = pageMetadata(
  'Features',
  'Explained matching, translation, a requirements checklist, Ask this tender, a team pipeline and a daily digest. Everything a bid team needs, with sources.',
  '/features',
);

interface FeatureSectionProps {
  id: string;
  title: string;
  body: string;
  points: readonly string[];
  isReversed?: boolean;
  children: React.ReactNode;
}

function FeatureSection({
  id,
  title,
  body,
  points,
  isReversed = false,
  children,
}: FeatureSectionProps) {
  return (
    <section
      aria-labelledby={id}
      className={cn(
        SECTION_WIDTH,
        'grid items-center gap-8 py-10 md:py-16 lg:grid-cols-2 lg:gap-16',
      )}
    >
      <div className={cn('flex flex-col gap-4', isReversed && 'lg:order-2')}>
        <h2 id={id} className="text-xl font-semibold md:text-2xl">
          {title}
        </h2>
        <p className="text-md text-ink-muted">{body}</p>
        <ul className="flex flex-col gap-2 text-base">
          {points.map((point) => (
            <li
              key={point}
              className="flex gap-2.5 before:mt-2.5 before:size-1.5 before:shrink-0 before:rounded-pill before:bg-accent"
            >
              {point}
            </li>
          ))}
        </ul>
      </div>
      <div
        className={cn(
          'rounded-lg border border-border bg-card p-5 shadow-overlay md:p-6',
          isReversed && 'lg:order-1',
        )}
      >
        {children}
      </div>
    </section>
  );
}

export default function FeaturesPage() {
  return (
    <>
      <PageHeader
        title="Everything a bid team needs, with the source next to it"
        intro="TenderLens does the reading so your team can do the deciding. Each feature below shows what you see in the product. The examples are samples."
      />

      <FeatureSection
        id="matching"
        title="Matching that explains itself"
        body="Every tender gets a fit score from 0 to 100. The score is built from five signals you can inspect, and the reasons quote the notice."
        points={[
          'Semantic similarity, CPV match, country, value range and keyword hits, shown as a breakdown.',
          'Reasons quote the notice, so you can check them in seconds.',
          'Mark a match as wrong and the feedback is kept for evaluation.',
        ]}
      >
        <div className="flex items-start gap-4">
          <ScoreBadge score={91} size="lg" />
          <div className="flex flex-1 flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-base font-semibold">
                Redesign and accessibility audit of the city web portal
              </p>
              <DeadlineChip daysLeft={12} />
            </div>
            <FitBreakdown
              items={[
                { label: 'Semantic match', value: 94 },
                { label: 'CPV match', value: 88 },
                { label: 'Country', value: 100 },
                { label: 'Value range', value: 82 },
                { label: 'Keyword hits', value: 76 },
              ]}
            />
          </div>
        </div>
      </FeatureSection>

      <FeatureSection
        id="translation"
        title="Any language, in English"
        body="Notices arrive in 24 languages. You read them in English, with the original one click away."
        points={[
          'Titles, descriptions and requirements are translated, then numbers and dates are checked against the original.',
          'Toggle to the original text at any time.',
          'Search works across languages, so a German notice can match an English profile.',
        ]}
        isReversed
      >
        <div className="flex flex-col gap-3 text-base">
          <div className="flex items-center justify-between">
            <Badge variant="outline">Original: German</Badge>
            <AIBadge label="AI translation" />
          </div>
          <p className="text-ink-muted">
            Neugestaltung und Barrierefreiheitsprüfung des städtischen Webportals
          </p>
          <p className="font-medium">Redesign and accessibility audit of the city web portal</p>
        </div>
      </FeatureSection>

      <FeatureSection
        id="checklist"
        title="Requirements checklist"
        body="Eligibility rules are buried in long notices. We pull them out and compare each one with your company profile."
        points={[
          'Each requirement is marked met, unclear or not met.',
          'The sentence it came from is shown under it.',
          'Unclear means we could not tell from your profile, so you decide.',
        ]}
      >
        <ul className="flex flex-col gap-3">
          <RequirementItem
            status="met"
            requirement="Three public sector web projects in the last five years"
            source="Tenderers must list at least three comparable projects delivered since 2021."
            citation={1}
          />
          <RequirementItem
            status="unclear"
            requirement="ISO 27001 certificate or equivalent"
            source="Proof of an information security management system is required at award."
            citation={2}
          />
        </ul>
      </FeatureSection>

      <FeatureSection
        id="ask"
        title="Ask this tender"
        body="Ask a question and get an answer from the notice, with a citation that highlights the passage."
        points={[
          'Answers use only that tender, so nothing is mixed in from elsewhere.',
          'If the notice does not say, the answer says so.',
          'Suggested questions cover dates, award criteria and eligibility.',
        ]}
        isReversed
      >
        <div className="flex flex-col gap-3 text-base">
          <p className="self-end rounded-lg bg-accent-soft px-4 py-2.5">
            When is the submission deadline?
          </p>
          <p className="rounded-lg bg-surface-sunken px-4 py-2.5">
            Offers must arrive by 9 December 2026 at 12:00 CET <CitationChip index={1} />. Questions
            to the buyer close six days earlier <CitationChip index={2} />.
          </p>
        </div>
      </FeatureSection>

      <FeatureSection
        id="pipeline"
        title="Team pipeline and daily digest"
        body="Move tenders through Watching, Qualifying, Preparing, Submitted, Won, Lost and No-bid, and get one email when something new fits."
        points={[
          'Owners, deadline chips, comments and @mentions on every card.',
          'Two people moving the same card see a conflict message, not a silent overwrite.',
          'The digest goes out once a day at the time you choose, and not at all on quiet days.',
        ]}
      >
        <ol className="grid grid-cols-3 gap-2 text-center text-sm">
          {['Watching', 'Qualifying', 'Preparing'].map((stage, index) => (
            <li key={stage} className="flex flex-col gap-2 rounded bg-surface-sunken p-2">
              <span className="font-medium">{stage}</span>
              <span className="rounded border border-border bg-card px-2 py-3 text-xs text-ink-muted">
                {[4, 2, 1][index]} tenders
              </span>
            </li>
          ))}
        </ol>
      </FeatureSection>

      <section className={cn(SECTION_WIDTH, 'pb-16 md:pb-24')} aria-label="Get started">
        <div className="flex flex-col items-start gap-4 rounded-lg border border-border bg-card p-6 md:flex-row md:items-center md:justify-between md:p-8">
          <p className="text-lg font-semibold">See it on live notices before you sign up.</p>
          <Link href="/explore" className={buttonVariants({ size: 'lg' })}>
            Explore live tenders
          </Link>
        </div>
      </section>
    </>
  );
}

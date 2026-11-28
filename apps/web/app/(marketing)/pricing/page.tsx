import Link from 'next/link';
import { Faq, type FaqItem } from '@/components/marketing/faq';
import { PLANS } from '@/components/marketing/plans';
import { PageHeader, Section } from '@/components/marketing/section';
import { PlanCard } from '@/components/tl/plan-card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { pageMetadata } from '@/lib/seo';

export const metadata = pageMetadata(
  'Pricing',
  'Free, Pro and Team plans for bid teams. Start free with one company profile and upgrade when you need more profiles, seats and AI questions.',
  '/pricing',
);

const COMPARISON: readonly (readonly [string, string, string, string])[] = [
  ['Company profiles', '1', '3', '10'],
  ['Seats', '1', '3', '10'],
  ['Alerts', '3', 'Unlimited', 'Unlimited'],
  ['Ask this tender', '10 per day', '100 per day', '300 per day'],
  ['Bid assistant', '3 per month', 'Unlimited', 'Unlimited'],
  ['Pipeline and team notes', 'No', 'Yes', 'Yes'],
  ['Insights', 'Basic', 'Full', 'Full'],
];

const FAQ_ITEMS: readonly FaqItem[] = [
  {
    question: 'Do I need a credit card to start?',
    answer: 'No. The Free plan needs only an email address, and it does not expire.',
  },
  {
    question: 'What happens when I hit a limit?',
    answer:
      'You see which limit you reached and when it resets. Nothing is deleted, and your existing matches stay visible.',
  },
  {
    question: 'Can I change plans later?',
    answer:
      'Yes. Upgrade or downgrade from the billing page at any time. Changes apply from the next billing period.',
  },
  {
    question: 'Is the billing real?',
    answer:
      'No. This is a demo and billing runs in Stripe test mode. Use the test card 4242 4242 4242 4242 and no money moves.',
  },
];

export default function PricingPage() {
  return (
    <>
      <PageHeader
        align="center"
        title="Simple plans for bid teams"
        intro="Start free with one company profile. Upgrade when your team needs more profiles, seats and AI questions."
      >
        <p className="rounded-pill bg-highlight px-4 py-1.5 text-sm text-warning">
          Demo billing: Stripe test mode. Use card 4242 4242 4242 4242. No real charges.
        </p>
      </PageHeader>

      <Section className="pt-4 md:pt-4" aria-label="Plans">
        <div className="grid gap-5 lg:grid-cols-3">
          {PLANS.map((plan) => (
            <PlanCard key={plan.name} plan={plan} isHighlighted={plan.name === 'Pro'} />
          ))}
        </div>
      </Section>

      <Section heading="Compare plans" headingId="compare-heading" className="pt-0 md:pt-0">
        <Table aria-labelledby="compare-heading">
          <TableHeader>
            <TableRow>
              <TableHead>Feature</TableHead>
              <TableHead>Free</TableHead>
              <TableHead>Pro</TableHead>
              <TableHead>Team</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {COMPARISON.map(([feature, free, pro, team]) => (
              <TableRow key={feature}>
                <TableCell className="font-medium text-ink">{feature}</TableCell>
                <TableCell>{free}</TableCell>
                <TableCell>{pro}</TableCell>
                <TableCell>{team}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>

      <Section heading="Pricing questions" headingId="pricing-faq-heading" className="pt-0 md:pt-0">
        <div className="max-w-3xl">
          <Faq items={FAQ_ITEMS} />
        </div>
        <p className="mt-6 text-sm text-ink-muted">
          More questions?{' '}
          <Link href="/contact" className="text-accent underline underline-offset-4">
            Contact us
          </Link>
          .
        </p>
      </Section>
    </>
  );
}

import Link from 'next/link';
import { PageHeader, Section } from '@/components/marketing/section';
import { StatTile } from '@/components/tl/stat-tile';
import { Badge } from '@/components/ui/badge';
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
  'Quality',
  'How NoticeLens measures matching quality: 200 real TED notices, hand-written labels, and a test that reruns on every change. Figures on this page are samples until the first accepted run.',
  '/quality',
);

const METRICS = [
  { label: 'Match precision', value: '0.00', hint: 'Share of suggested matches that are relevant' },
  { label: 'Match recall', value: '0.00', hint: 'Share of relevant tenders we suggest' },
  { label: 'F1', value: '0.00', hint: 'Balance of precision and recall' },
  { label: 'Precision at 10', value: '0.00', hint: 'Relevant tenders in the top ten per profile' },
  { label: 'Summary faithfulness', value: '0.00', hint: 'Claims supported by the notice' },
  { label: 'Requirement accuracy', value: '0.00', hint: 'Requirements extracted correctly' },
] as const;

const HISTORY = [
  ['Run 1', 'Sample', '0.00', 'replay'],
  ['Run 2', 'Sample', '0.00', 'replay'],
  ['Run 3', 'Sample', '0.00', 'live'],
] as const;

const RUBRIC = [
  {
    label: 'Relevant',
    body: 'The company could credibly bid and would want to know about this tender.',
  },
  {
    label: 'Not relevant',
    body: 'The scope, sector, size or location rules the company out, or makes bidding pointless.',
  },
  {
    label: 'Unsure',
    body: 'The notice is too vague to call. Unsure labels are reported separately and never counted as correct.',
  },
] as const;

export default function QualityPage() {
  return (
    <>
      <PageHeader
        eyebrow="Measured, not claimed"
        title="How well does NoticeLens match tenders?"
        intro="We label real notices by hand, run the matcher against them, and publish the result. The numbers below are placeholders until the first accepted run."
      >
        <Badge variant="warning">Sample figures. Not real results.</Badge>
      </PageHeader>

      <Section
        heading="Latest run"
        headingId="metrics-heading"
        intro="Default threshold, replay mode."
      >
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {METRICS.map((metric) => (
            <StatTile key={metric.label} {...metric} isSample />
          ))}
        </dl>
      </Section>

      <Section heading="Method" headingId="method-heading" className="pt-0 md:pt-0">
        <div className="grid max-w-4xl gap-6 text-base text-ink-muted md:grid-cols-2">
          <p>
            The dataset is 200 real TED notices, each paired with three company profiles, for 600
            labeled pairs. Labels are written by hand, with a reason, before any model sees them.
          </p>
          <p>
            The matcher scores every pair. We compare its decision with the label and report
            precision, recall and F1. Summaries and requirement lists are checked against
            hand-annotated notices.
          </p>
          <p>
            Replay mode uses recorded model responses, so results are exact and cost nothing. Live
            mode calls the models and is run before releases.
          </p>
          <p>
            A change that lowers F1 by more than 0.03 against the last accepted baseline fails the
            build.
          </p>
        </div>
      </Section>

      <Section heading="Labeling rubric" headingId="rubric-heading" className="pt-0 md:pt-0">
        <dl className="grid gap-4 md:grid-cols-3">
          {RUBRIC.map((item) => (
            <div key={item.label} className="rounded-lg border border-border bg-card p-5">
              <dt className="mb-1 text-md font-semibold">{item.label}</dt>
              <dd className="text-base text-ink-muted">{item.body}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section heading="History" headingId="history-heading" className="pt-0 md:pt-0">
        <Table aria-labelledby="history-heading">
          <TableHeader>
            <TableRow>
              <TableHead>Run</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>F1</TableHead>
              <TableHead>Mode</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {HISTORY.map(([run, status, f1, mode]) => (
              <TableRow key={run}>
                <TableCell className="font-medium text-ink">{run}</TableCell>
                <TableCell>{status}</TableCell>
                <TableCell className="font-mono">{f1}</TableCell>
                <TableCell>{mode}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <p className="mt-4 text-sm text-ink-muted">
          A line chart of F1 per run appears here once there are accepted runs.
        </p>
      </Section>

      <Section heading="Where it fails" headingId="failures-heading" className="pt-0 md:pt-0">
        <p className="max-w-3xl text-base text-ink-muted">
          Every accepted run lists the pairs the matcher got wrong, with the notice, the label and
          the reason, so you can see the failure modes and not only the average. The dataset and
          labels live in the project repository. See the{' '}
          <Link href="/docs" className="text-accent underline underline-offset-4">
            docs
          </Link>{' '}
          for how matching works.
        </p>
      </Section>
    </>
  );
}

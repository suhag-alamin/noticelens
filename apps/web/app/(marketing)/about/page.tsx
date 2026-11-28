import Link from 'next/link';
import { PageHeader } from '@/components/marketing/section';
import { Prose } from '@/components/marketing/prose';
import { pageMetadata } from '@/lib/seo';

export const metadata = pageMetadata(
  'About',
  'Why TenderLens exists, what it does with EU procurement data, and the principles behind it.',
  '/about',
);

export default function AboutPage() {
  return (
    <>
      <PageHeader
        title="About TenderLens"
        intro="A tool for people who read contracts, built to make the first read faster and the decision better."
      />
      <Prose>
        <h2>Why it exists</h2>
        <p>
          EU public buyers publish thousands of notices every week, in 24 languages. A small company
          that could win many of them never sees most. Reading one notice properly takes 20 to 40
          minutes, and deciding whether to bid takes longer.
        </p>
        <p>
          TenderLens does the first read. It translates, summarizes, scores each notice against your
          company, and shows the sentences behind every claim, so a person can check the work
          quickly.
        </p>

        <h2>Principles</h2>
        <ul>
          <li>Show the source. Every AI claim links to the passage it came from.</li>
          <li>
            Say when the notice does not say. A missing answer is better than a confident guess.
          </li>
          <li>
            Measure in public. Matching quality is tested on hand-labeled notices and published.
          </li>
          <li>Keep data separate. Each workspace is isolated at the database level.</li>
        </ul>

        <h2>Data</h2>
        <p>
          Notices come from TED, the Publications Office of the EU, through its public Search API.
          We link every tender to its TED page and do not crawl buyer document portals.
        </p>

        <h2>Get in touch</h2>
        <p>
          Questions, corrections or ideas are welcome on the{' '}
          <Link href="/contact">contact page</Link>.
        </p>
      </Prose>
    </>
  );
}

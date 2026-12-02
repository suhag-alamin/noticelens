import Link from 'next/link';
import { Prose } from '@/components/marketing/prose';
import { PageHeader } from '@/components/marketing/section';
import { pageMetadata } from '@/lib/seo';

export const metadata = pageMetadata(
  'Imprint',
  'Provider information for NoticeLens.',
  '/legal/imprint',
);

export default function ImprintPage() {
  return (
    <>
      <PageHeader
        title="Imprint"
        intro="Provider information required for websites that target the EU."
      />
      <Prose>
        <h2>Provider</h2>
        <p>
          Operator name, postal address and registration details will be published here before
          public launch.
        </p>

        <h2>Contact</h2>
        <p>
          Use the <Link href="/contact">contact page</Link> to reach us.
        </p>

        <h2>Data source</h2>
        <p>
          Tender notices are published by the Publications Office of the European Union on TED
          (Tenders Electronic Daily). NoticeLens is not affiliated with or endorsed by the European
          Union.
        </p>
      </Prose>
    </>
  );
}

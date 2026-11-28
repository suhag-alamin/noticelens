import { Prose } from '@/components/marketing/prose';
import { PageHeader } from '@/components/marketing/section';
import { pageMetadata } from '@/lib/seo';

export const metadata = pageMetadata(
  'Terms of service',
  'The terms for using TenderLens, including the demo status of billing and the limits of AI output.',
  '/legal/terms',
);

export default function TermsPage() {
  return (
    <>
      <PageHeader title="Terms of service" intro="Last updated 27 November 2026." />
      <Prose>
        <h2>The service</h2>
        <p>
          TenderLens helps you find and assess public tenders published on TED. It is a decision
          aid. It does not submit bids, write bid documents or give legal advice.
        </p>

        <h2>AI output</h2>
        <p>
          Summaries, scores, checklists and recommendations are generated automatically and can be
          wrong. Each one links to its source in the notice. Check the source and the original
          notice on TED before you rely on anything, and before every bid decision.
        </p>

        <h2>Demo billing</h2>
        <p>
          Paid plans run in Stripe test mode. No real payment is taken and no real invoices are
          issued.
        </p>

        <h2>Your account</h2>
        <p>
          You are responsible for what you upload and for keeping your credentials safe. Do not
          upload data you have no right to share, and do not use the service to attack, overload or
          scrape it.
        </p>

        <h2>Availability</h2>
        <p>
          The service runs on a single server and is offered as is. We aim for 99% monthly
          availability but do not guarantee it.
        </p>

        <h2>Changes</h2>
        <p>
          We may update these terms. Material changes are announced in the product before they
          apply.
        </p>
      </Prose>
    </>
  );
}

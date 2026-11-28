import Link from 'next/link';
import { PageHeader } from '@/components/marketing/section';
import { Prose } from '@/components/marketing/prose';
import { pageMetadata } from '@/lib/seo';

export const metadata = pageMetadata(
  'Docs: getting started',
  'Create a workspace, describe your company, and read your first matches in TenderLens.',
  '/docs',
);

export default function DocsPage() {
  return (
    <>
      <PageHeader
        title="Getting started"
        intro="From sign-up to your first matches takes about five minutes."
      />
      <Prose>
        <h2>1. Create a workspace</h2>
        <p>
          Sign up with your email or Google. Name your workspace, choose your country and team size.
          A workspace holds your company profiles, your pipeline and your teammates.
        </p>

        <h2>2. Describe your company</h2>
        <p>
          Upload a capability statement as PDF or DOCX, or paste a description. TenderLens extracts
          your services, sectors, technologies, certifications, past clients, typical contract size
          and preferred countries. Review the result and edit anything that is wrong. Nothing is
          saved until you confirm.
        </p>

        <h2>3. Set your preferences</h2>
        <p>
          Pick the countries and languages you bid in, your minimum and maximum contract value, and
          the CPV codes to watch. CPV codes are pre-filled from your profile and you can change
          them.
        </p>

        <h2>4. Choose your alerts</h2>
        <p>
          Turn the daily digest on or off and pick the time of day. The email is sent only when
          there is something new above your threshold, and every email has a one-click unsubscribe
          link.
        </p>

        <h2>5. Read your first matches</h2>
        <p>
          Matching runs as soon as you finish. Each tender shows a fit score, the reasons, and the
          requirements checklist. Open one to see the summary, ask questions about the notice, and
          record a bid or no-bid decision.
        </p>

        <h2>Next</h2>
        <ul>
          <li>
            Read <Link href="/blog/how-tenderlens-works">how TenderLens works</Link> for the full
            path from notice to score.
          </li>
          <li>
            Check <Link href="/quality">the quality page</Link> to see how matching is measured.
          </li>
          <li>
            <Link href="/contact">Contact us</Link> if something is unclear.
          </li>
        </ul>
      </Prose>
    </>
  );
}

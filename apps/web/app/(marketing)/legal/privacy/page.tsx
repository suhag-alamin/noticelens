import { Prose } from '@/components/marketing/prose';
import { PageHeader } from '@/components/marketing/section';
import { pageMetadata } from '@/lib/seo';

export const metadata = pageMetadata(
  'Privacy policy',
  'What data NoticeLens stores, where it is stored, what is sent to AI providers, and how to export or delete it.',
  '/legal/privacy',
);

export default function PrivacyPage() {
  return (
    <>
      <PageHeader title="Privacy policy" intro="Last updated 27 November 2026." />
      <Prose>
        <h2>What we store</h2>
        <p>
          Your account details (name, email, password hash), your workspace and its members, the
          company profiles you create, your pipeline, notes and comments, and the questions you ask
          about tenders. Tender notices themselves are public data from TED.
        </p>

        <h2>Where it is stored</h2>
        <p>
          Data is stored on servers in the European Union. Company profiles can contain confidential
          business information, and we do not use them to train models.
        </p>

        <h2>What is sent to AI providers</h2>
        <p>
          To translate notices, summarize them and answer questions, NoticeLens sends text to the
          language model providers Google (Gemini) and Groq. This can include text from your company
          profile and your questions. On free tiers, providers may use submitted content to improve
          their products, so do not upload personal data of people other than yourself or your
          colleagues, and do not include secrets in a profile.
        </p>

        <h2>Cookies</h2>
        <p>
          We use one essential session cookie to keep you signed in. We do not use advertising or
          tracking cookies.
        </p>

        <h2>Retention</h2>
        <p>
          Server logs are kept for 30 days and do not contain profile text, chat content or tokens.
          When you delete your account it is disabled immediately and permanently removed after 30
          days.
        </p>

        <h2>Your rights</h2>
        <p>
          You can export your data as a JSON archive and delete your workspace from the settings
          page. For other requests under the GDPR, such as access or correction, use the contact
          page.
        </p>
      </Prose>
    </>
  );
}

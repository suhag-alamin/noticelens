import { ContactForm } from '@/components/marketing/contact-form';
import { PageHeader, SECTION_WIDTH } from '@/components/marketing/section';
import { pageMetadata } from '@/lib/seo';
import { cn } from '@/lib/utils';

export const metadata = pageMetadata(
  'Contact',
  'Questions about NoticeLens, pricing or a problem with a match? Send a message.',
  '/contact',
);

export default function ContactPage() {
  return (
    <>
      <PageHeader
        title="Contact"
        intro="Tell us what you need. For a bad match, include the tender reference and what you expected."
      />
      <section aria-label="Contact form" className={cn(SECTION_WIDTH, 'pb-16 md:pb-24')}>
        <div className="max-w-xl">
          <ContactForm />
        </div>
      </section>
    </>
  );
}

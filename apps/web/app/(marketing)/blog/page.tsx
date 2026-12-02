import Link from 'next/link';
import { PageHeader, SECTION_WIDTH } from '@/components/marketing/section';
import { formatPostDate, POSTS } from '@/lib/posts';
import { pageMetadata } from '@/lib/seo';
import { cn } from '@/lib/utils';

export const metadata = pageMetadata(
  'Blog',
  'Notes on how NoticeLens reads EU tenders, matches them to companies, and measures its own quality.',
  '/blog',
);

export default function BlogIndexPage() {
  return (
    <>
      <PageHeader title="Blog" intro="How NoticeLens works, and how we check that it does." />
      <section aria-label="Posts" className={cn(SECTION_WIDTH, 'pb-16 md:pb-24')}>
        <ul className="flex max-w-3xl flex-col gap-4">
          {POSTS.map((post) => (
            <li key={post.slug}>
              <article className="flex flex-col gap-2 rounded-lg border border-border bg-card p-6">
                <p className="text-sm text-ink-muted">
                  <time dateTime={post.date}>{formatPostDate(post.date)}</time>
                  {' · '}
                  {post.readingMinutes} min read
                </p>
                <h2 className="text-lg font-semibold">
                  <Link
                    href={`/blog/${post.slug}`}
                    className="rounded-sm hover:text-accent hover:underline hover:underline-offset-4"
                  >
                    {post.title}
                  </Link>
                </h2>
                <p className="text-base text-ink-muted">{post.description}</p>
              </article>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { JsonLd } from '@/components/marketing/json-ld';
import { Prose } from '@/components/marketing/prose';
import { SECTION_WIDTH } from '@/components/marketing/section';
import { formatPostDate, getPost, POSTS } from '@/lib/posts';
import { pageMetadata } from '@/lib/seo';
import { SITE_NAME, SITE_URL } from '@/lib/site';
import { cn } from '@/lib/utils';

interface PostPageProps {
  params: Promise<{ slug: string }>;
}

export const dynamicParams = false;

export function generateStaticParams(): { slug: string }[] {
  return POSTS.map((post) => ({ slug: post.slug }));
}

export async function generateMetadata({ params }: PostPageProps): Promise<Metadata> {
  const { slug } = await params;
  const post = getPost(slug);
  if (!post) return {};
  return pageMetadata(post.title, post.description, `/blog/${post.slug}`);
}

export default async function PostPage({ params }: PostPageProps) {
  const { slug } = await params;
  const post = getPost(slug);
  if (!post) notFound();

  const { default: Body } = await import(`@/content/blog/${post.slug}.mdx`);

  return (
    <article>
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'BlogPosting',
          headline: post.title,
          description: post.description,
          datePublished: post.date,
          author: { '@type': 'Organization', name: SITE_NAME },
          mainEntityOfPage: `${SITE_URL}/blog/${post.slug}`,
        }}
      />
      <header className={cn(SECTION_WIDTH, 'max-w-[720px] pt-12 pb-6 md:pt-20')}>
        <p className="mb-3 text-sm text-ink-muted">
          <time dateTime={post.date}>{formatPostDate(post.date)}</time>
          {' · '}
          {post.readingMinutes} min read
        </p>
        <h1 className="text-2xl font-semibold md:text-3xl">{post.title}</h1>
      </header>
      <Prose>
        <Body />
      </Prose>
    </article>
  );
}

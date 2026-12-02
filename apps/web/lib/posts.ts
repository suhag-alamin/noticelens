export interface PostMeta {
  slug: string;
  title: string;
  description: string;
  date: string;
  readingMinutes: number;
}

export const POSTS: readonly PostMeta[] = [
  {
    slug: 'how-noticelens-works',
    title: 'How NoticeLens works',
    description:
      'From a TED notice to a score you can check: ingestion, translation, matching and the sources behind every claim.',
    date: '2026-11-27',
    readingMinutes: 4,
  },
];

export function getPost(slug: string): PostMeta | undefined {
  return POSTS.find((post) => post.slug === slug);
}

export function formatPostDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

import type { MetadataRoute } from 'next';
import { POSTS } from '@/lib/posts';
import { SITE_URL } from '@/lib/site';

const STATIC_PATHS = [
  '/',
  '/features',
  '/pricing',
  '/quality',
  '/explore',
  '/about',
  '/blog',
  '/docs',
  '/contact',
  '/legal/privacy',
  '/legal/terms',
  '/legal/imprint',
] as const;

export default function sitemap(): MetadataRoute.Sitemap {
  const staticEntries = STATIC_PATHS.map((path) => ({
    url: `${SITE_URL}${path === '/' ? '' : path}`,
  }));
  const postEntries = POSTS.map((post) => ({
    url: `${SITE_URL}/blog/${post.slug}`,
    lastModified: new Date(`${post.date}T00:00:00Z`),
  }));
  return [...staticEntries, ...postEntries];
}

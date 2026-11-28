export const SITE_URL = process.env['NEXT_PUBLIC_SITE_URL'] ?? 'http://localhost:3000';

export const SITE_NAME = 'TenderLens';

export const SITE_DESCRIPTION =
  'TenderLens finds the EU public contracts your company can actually win, explains them in plain English, and helps your team decide whether to bid.';

export interface NavItem {
  href: string;
  label: string;
}

export const MAIN_NAV: readonly NavItem[] = [
  { href: '/features', label: 'Features' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/quality', label: 'Quality' },
  { href: '/explore', label: 'Explore tenders' },
  { href: '/blog', label: 'Blog' },
];

export const FOOTER_PRODUCT: readonly NavItem[] = [
  { href: '/features', label: 'Features' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/quality', label: 'Quality' },
  { href: '/explore', label: 'Explore tenders' },
];

export const FOOTER_COMPANY: readonly NavItem[] = [
  { href: '/about', label: 'About' },
  { href: '/blog', label: 'Blog' },
  { href: '/docs', label: 'Docs' },
  { href: '/contact', label: 'Contact' },
];

export const FOOTER_LEGAL: readonly NavItem[] = [
  { href: '/legal/privacy', label: 'Privacy' },
  { href: '/legal/terms', label: 'Terms' },
  { href: '/legal/imprint', label: 'Imprint' },
];

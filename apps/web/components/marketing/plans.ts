import type { Plan } from '@/components/tl/plan-card';

export const PLANS: readonly Plan[] = [
  {
    name: 'Free',
    price: 'EUR 0',
    period: 'forever',
    blurb: 'For a founder checking tenders once a week.',
    cta: 'Start free',
    href: '/signup',
    features: ['1 company profile', '1 seat', '3 alerts', '10 questions a day', 'Basic insights'],
  },
  {
    name: 'Pro',
    price: 'EUR 29',
    period: 'per month',
    blurb: 'For a small bid team working tenders every day.',
    cta: 'Upgrade to Pro',
    href: '/app/settings/billing?plan=pro',
    badge: 'Most teams',
    features: [
      '3 company profiles',
      '3 seats',
      'Unlimited alerts',
      '100 questions a day',
      'Bid assistant and pipeline',
    ],
  },
  {
    name: 'Team',
    price: 'EUR 79',
    period: 'per month',
    blurb: 'For companies bidding in several sectors.',
    cta: 'Upgrade to Team',
    href: '/app/settings/billing?plan=team',
    features: [
      '10 company profiles',
      '10 seats',
      'Unlimited alerts',
      '300 questions a day',
      'Full insights',
    ],
  },
];

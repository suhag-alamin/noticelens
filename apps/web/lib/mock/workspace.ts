import type {
  AlertDto,
  BillingDto,
  MemberDto,
  NotificationDto,
  SessionDto,
  WorkspaceDto,
} from '@noticelens/shared';
import { addDays, MOCK_NOW } from './util';

export const WORKSPACES: readonly WorkspaceDto[] = [
  { id: 'w1', name: 'Nordlicht Digital', plan: 'pro', country: 'DE' },
  { id: 'w2', name: 'Kovač Data Studio', plan: 'free', country: 'AT' },
];

export const MEMBERS: readonly MemberDto[] = [
  {
    id: 'u1',
    name: 'Ana Krause',
    email: 'ana@nordlicht.example',
    initials: 'AK',
    role: 'owner',
    status: 'active',
    lastActiveAt: addDays(MOCK_NOW, 0),
  },
  {
    id: 'u2',
    name: 'Jonas Weber',
    email: 'jonas@nordlicht.example',
    initials: 'JW',
    role: 'admin',
    status: 'active',
    lastActiveAt: addDays(MOCK_NOW, -0.1),
  },
  {
    id: 'u3',
    name: 'Mira Kovač',
    email: 'mira@nordlicht.example',
    initials: 'MK',
    role: 'member',
    status: 'active',
    lastActiveAt: addDays(MOCK_NOW, -2),
  },
  {
    id: 'u5',
    name: 'Lea Hartmann',
    email: 'lea@nordlicht.example',
    initials: 'LH',
    role: 'member',
    status: 'invited',
    lastActiveAt: null,
  },
];

export const NOTIFICATIONS: readonly NotificationDto[] = [
  {
    id: 'n1',
    kind: 'match',
    title: 'New strong match: 91',
    body: 'Redesign and accessibility audit of the city web portal, Stadt Leipzig',
    href: '/app/tenders/t01',
    at: addDays(MOCK_NOW, -0.05),
    isRead: false,
  },
  {
    id: 'n2',
    kind: 'deadline',
    title: 'Deadline in 3 days',
    body: 'Inspection and digital twin of two bridges',
    href: '/app/tenders/t26',
    at: addDays(MOCK_NOW, -0.2),
    isRead: false,
  },
  {
    id: 'n3',
    kind: 'assigned',
    title: 'Jonas Weber assigned you',
    body: 'Maintenance of the regional tourism website',
    href: '/app/tenders/t03',
    at: addDays(MOCK_NOW, -0.4),
    isRead: false,
  },
  {
    id: 'n4',
    kind: 'mention',
    title: 'Mira Kovač mentioned you',
    body: '"@Ana please check the clarification deadline"',
    href: '/app/tenders/t17',
    at: addDays(MOCK_NOW, -1.1),
    isRead: true,
  },
  {
    id: 'n5',
    kind: 'match',
    title: '4 new matches above 80',
    body: "From today's TED publications",
    href: '/app/tenders',
    at: addDays(MOCK_NOW, -1.3),
    isRead: true,
  },
  {
    id: 'n6',
    kind: 'deadline',
    title: 'Deadline in 7 days',
    body: 'Maintenance of the regional tourism website',
    href: '/app/tenders/t03',
    at: addDays(MOCK_NOW, -2.2),
    isRead: true,
  },
  {
    id: 'n7',
    kind: 'assigned',
    title: 'Mira Kovač assigned you',
    body: 'Development of a citizen services web application',
    href: '/app/tenders/t02',
    at: addDays(MOCK_NOW, -3.1),
    isRead: true,
  },
  {
    id: 'n8',
    kind: 'match',
    title: 'New match: 84',
    body: 'Development of an e-government service portal',
    href: '/app/tenders/t17',
    at: addDays(MOCK_NOW, -3.5),
    isRead: true,
  },
];

export const ALERTS: readonly AlertDto[] = [
  {
    id: 'a1',
    name: 'Strong web matches',
    profileId: 'p1',
    minScore: 80,
    countries: ['DE', 'AT', 'NL'],
    frequency: 'daily',
    channel: 'email',
    isActive: true,
    lastSentAt: addDays(MOCK_NOW, -1),
  },
  {
    id: 'a2',
    name: 'Accessibility audits',
    profileId: 'p1',
    minScore: 60,
    countries: ['DE', 'ES', 'FR'],
    frequency: 'weekly',
    channel: 'email',
    isActive: true,
    lastSentAt: addDays(MOCK_NOW, -4),
  },
  {
    id: 'a3',
    name: 'Data platforms',
    profileId: 'p2',
    minScore: 70,
    countries: ['DE', 'NL'],
    frequency: 'daily',
    channel: 'in-app',
    isActive: false,
    lastSentAt: null,
  },
];

export const BILLING: BillingDto = {
  plan: 'pro',
  status: 'active',
  renewsAt: addDays(MOCK_NOW, 19),
  usage: [
    { label: 'Company profiles', used: 2, limit: 3, period: 'total' },
    { label: 'Seats', used: 3, limit: 3, period: 'total' },
    { label: 'Ask this tender questions', used: 42, limit: 100, period: 'today' },
    { label: 'Bid/no-bid assistant', used: 11, limit: null, period: 'this month' },
  ],
  invoices: [
    { id: 'INV-2026-011', date: addDays(MOCK_NOW, -10), amountEur: 29, status: 'paid' },
    { id: 'INV-2026-010', date: addDays(MOCK_NOW, -41), amountEur: 29, status: 'paid' },
    { id: 'INV-2026-009', date: addDays(MOCK_NOW, -71), amountEur: 29, status: 'paid' },
  ],
};

export const SESSIONS: readonly SessionDto[] = [
  {
    id: 's1',
    device: 'Firefox on Ubuntu',
    location: 'Hamburg, DE',
    lastActiveAt: addDays(MOCK_NOW, 0),
    isCurrent: true,
  },
  {
    id: 's2',
    device: 'Safari on iPhone',
    location: 'Hamburg, DE',
    lastActiveAt: addDays(MOCK_NOW, -1.5),
    isCurrent: false,
  },
  {
    id: 's3',
    device: 'Chrome on Windows',
    location: 'Berlin, DE',
    lastActiveAt: addDays(MOCK_NOW, -9),
    isCurrent: false,
  },
];

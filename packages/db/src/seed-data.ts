export interface PlanSeed {
  code: string;
  name: string;
  priceCents: number;
  limits: Record<string, number | boolean | string | null>;
}

export interface TenderSeed {
  publicationNumber: string;
  buyer: { country: string; name: string };
  title: string;
  description: string;
  cpvCodes: string[];
  country: string;
  valueCents: number;
  publishedAt: string;
  deadlineAt: string;
  chunks: Array<{ section: string; content: string }>;
}

export const PLAN_SEEDS: readonly PlanSeed[] = [
  {
    code: 'free',
    name: 'Free',
    priceCents: 0,
    limits: { profiles: 1, seats: 1, alerts: 3, askPerDay: 10, bidAssistPerMonth: 3, pipeline: false, insights: 'basic' },
  },
  {
    code: 'pro',
    name: 'Pro',
    priceCents: 2900,
    limits: { profiles: 3, seats: 3, alerts: null, askPerDay: 100, bidAssistPerMonth: null, pipeline: true, insights: 'full' },
  },
  {
    code: 'team',
    name: 'Team',
    priceCents: 7900,
    limits: { profiles: 10, seats: 10, alerts: null, askPerDay: 300, bidAssistPerMonth: null, pipeline: true, insights: 'full' },
  },
];

const SECTORS = [
  { cpv: '72000000', subject: 'IT services and software development', object: 'a case management platform' },
  { cpv: '45000000', subject: 'construction works', object: 'a municipal school extension' },
  { cpv: '90000000', subject: 'environmental and waste services', object: 'separate bio waste collection' },
  { cpv: '85000000', subject: 'health and social care services', object: 'outpatient scheduling software' },
  { cpv: '79000000', subject: 'business and consulting services', object: 'procurement advisory support' },
  { cpv: '34000000', subject: 'transport equipment', object: 'a fleet of electric buses' },
  { cpv: '48000000', subject: 'software packages', object: 'a geographic information system' },
  { cpv: '71000000', subject: 'engineering and architectural services', object: 'a flood protection study' },
];

const BUYERS = [
  { country: 'DE', name: 'Stadt Leipzig' },
  { country: 'FR', name: 'Region Auvergne-Rhone-Alpes' },
  { country: 'ES', name: 'Ayuntamiento de Valencia' },
  { country: 'IT', name: 'Comune di Bologna' },
  { country: 'NL', name: 'Gemeente Utrecht' },
  { country: 'PL', name: 'Urzad Miasta Gdansk' },
  { country: 'SE', name: 'Region Skane' },
  { country: 'BE', name: 'Vlaamse Overheid' },
  { country: 'AT', name: 'Land Oberoesterreich' },
  { country: 'FI', name: 'City of Tampere' },
];

const MS_PER_DAY = 86_400_000;
const FIRST_PUBLISHED = Date.UTC(2026, 10, 1);
const DEADLINE_OFFSET_DAYS = 45;

export function buildSeedTenders(count = 50): TenderSeed[] {
  return Array.from({ length: count }, (_, index) => {
    const sector = SECTORS[index % SECTORS.length]!;
    const buyer = BUYERS[index % BUYERS.length]!;
    const published = FIRST_PUBLISHED + index * MS_PER_DAY;
    const title = `${sector.subject}: ${sector.object} for ${buyer.name}`;
    const description = `${buyer.name} invites tenders for ${sector.object}. Scope covers ${sector.subject}, delivery in phases over 24 months, with a mandatory site visit and a security clearance requirement.`;
    return {
      publicationNumber: `2026-D${String(index + 1).padStart(5, '0')}`,
      buyer,
      title,
      description,
      cpvCodes: [sector.cpv, `${sector.cpv.slice(0, 2)}200000`],
      country: buyer.country,
      valueCents: (150_000 + (index % 9) * 75_000) * 100,
      publishedAt: new Date(published).toISOString(),
      deadlineAt: new Date(published + DEADLINE_OFFSET_DAYS * MS_PER_DAY).toISOString(),
      chunks: [
        { section: 'title', content: title },
        { section: 'description', content: description },
        {
          section: 'requirements',
          content: `Tenderers must show three comparable references in ${sector.subject} and an annual turnover of at least EUR 500000.`,
        },
      ],
    };
  });
}

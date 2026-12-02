import type { CompanyProfileDto } from '@noticelens/shared';
import { addDays, MOCK_NOW } from './util';

export const PROFILES: readonly CompanyProfileDto[] = [
  {
    id: 'p1',
    name: 'Web development and accessibility',
    version: 3,
    summary:
      'Nordlicht Digital builds accessible websites and web applications for public sector clients in Germany, Austria and the Netherlands. We run WCAG audits and migrate legacy intranets.',
    services: [
      'Web development',
      'Accessibility audits',
      'UX design',
      'CMS migration',
      'Software maintenance',
    ],
    sectors: ['Public administration', 'Culture', 'Tourism'],
    technologies: ['React', 'TypeScript', 'Drupal', 'PostgreSQL', 'Node.js'],
    certifications: ['ISO 27001', 'BITV test certified'],
    pastClients: ['Stadt Dresden', 'Landkreis Harz', 'Land Salzburg'],
    valueMinEur: 40_000,
    valueMaxEur: 300_000,
    countries: ['DE', 'AT', 'NL', 'FR', 'ES', 'IT', 'PL'],
    languages: ['de', 'en', 'nl'],
    cpvCodes: ['72413000', '72212000', '72267000'],
    isActive: true,
    updatedAt: addDays(MOCK_NOW, -6),
    versions: [
      { version: 3, updatedAt: addDays(MOCK_NOW, -6), note: 'Added Drupal and BITV certification' },
      {
        version: 2,
        updatedAt: addDays(MOCK_NOW, -41),
        note: 'Raised maximum contract value to EUR 300,000',
      },
      {
        version: 1,
        updatedAt: addDays(MOCK_NOW, -90),
        note: 'Created from capability statement PDF',
      },
    ],
  },
  {
    id: 'p2',
    name: 'Data consulting',
    version: 1,
    summary:
      'Our data team designs data platforms, dashboards and quality pipelines for transport, water and statistics agencies.',
    services: ['Data platforms', 'Dashboards', 'Data quality', 'Open data portals'],
    sectors: ['Transport', 'Water', 'Statistics'],
    technologies: ['Python', 'dbt', 'PostgreSQL', 'Apache Superset'],
    certifications: ['ISO 27001'],
    pastClients: ['Verkehrsverbund Berlin', 'Waterschap Vechtstromen'],
    valueMinEur: 80_000,
    valueMaxEur: 500_000,
    countries: ['DE', 'NL', 'AT', 'IT', 'ES'],
    languages: ['de', 'en'],
    cpvCodes: ['72310000', '72322000', '72510000'],
    isActive: true,
    updatedAt: addDays(MOCK_NOW, -20),
    versions: [
      { version: 1, updatedAt: addDays(MOCK_NOW, -20), note: 'Created from pasted description' },
    ],
  },
];

export function getProfile(id: string): CompanyProfileDto {
  const profile = PROFILES.find((entry) => entry.id === id) ?? PROFILES[0];
  if (!profile) throw new Error('No profiles in mock data');
  return profile;
}

export const SERVICE_SUGGESTIONS = [
  'Web development',
  'Mobile apps',
  'Cloud migration',
  'Cybersecurity',
  'Data platforms',
  'UX design',
  'Project management',
  'DevOps',
] as const;

export const EXTRACTED_PROFILE = {
  summary:
    'Nordlicht Digital is a 22 person agency in Hamburg building accessible websites and web applications for public sector clients. We hold ISO 27001 and deliver in German, English and Dutch.',
  services: ['Web development', 'Accessibility audits', 'UX design', 'CMS migration'],
  sectors: ['Public administration', 'Culture', 'Tourism'],
  technologies: ['React', 'TypeScript', 'Drupal', 'PostgreSQL'],
  certifications: ['ISO 27001'],
  pastClients: ['Stadt Dresden', 'Landkreis Harz'],
  valueMinEur: 40_000,
  valueMaxEur: 300_000,
  countries: ['DE', 'AT', 'NL'],
  cpvCodes: ['72413000', '72212000'],
} as const;

export interface SampleCpv {
  code: string;
  label: string;
}

export interface SampleTender {
  id: string;
  title: string;
  buyer: string;
  country: string;
  valueEur: number;
  daysLeft: number;
  score: number;
  procedure: string;
  cpv: readonly SampleCpv[];
  summary: string;
}

export const SAMPLE_TENDERS: readonly SampleTender[] = [
  {
    id: 'sample-1',
    title: 'Redesign and accessibility audit of the city web portal',
    buyer: 'Stadt Leipzig',
    country: 'DE',
    valueEur: 180_000,
    daysLeft: 12,
    score: 91,
    procedure: 'Open procedure',
    cpv: [
      { code: '72413000', label: 'Website design' },
      { code: '72212224', label: 'Web editing software' },
    ],
    summary:
      'The city wants a new public web portal and a WCAG 2.2 AA audit of the current one. Delivery in 14 months, content migration included.',
  },
  {
    id: 'sample-2',
    title: 'Development of a citizen services web application',
    buyer: 'Gemeente Utrecht',
    country: 'NL',
    valueEur: 240_000,
    daysLeft: 19,
    score: 86,
    procedure: 'Open procedure',
    cpv: [
      { code: '72212000', label: 'Application software development' },
      { code: '72262000', label: 'Software development services' },
    ],
    summary:
      'A web application for permit requests and status tracking, integrated with the national identity login. Two-year contract with a one-year option.',
  },
  {
    id: 'sample-3',
    title: 'Maintenance of the regional tourism website',
    buyer: 'Land Tirol',
    country: 'AT',
    valueEur: 60_000,
    daysLeft: 7,
    score: 74,
    procedure: 'Negotiated without publication',
    cpv: [{ code: '72267000', label: 'Software maintenance and repair' }],
    summary:
      'Hosting, security updates and small feature work for the regional tourism site, with a monthly hours budget and a 24-hour fix window for critical bugs.',
  },
  {
    id: 'sample-4',
    title: 'Frontend framework migration for an intranet',
    buyer: 'Ministère de la Culture',
    country: 'FR',
    valueEur: 95_000,
    daysLeft: 25,
    score: 68,
    procedure: 'Open procedure',
    cpv: [
      { code: '72212200', label: 'Networking software development' },
      { code: '72224000', label: 'Project management consultancy' },
    ],
    summary:
      'Migration of a ten-year-old intranet frontend to a maintained framework, with a test suite and documentation. Staff of about 3,000 use it daily.',
  },
  {
    id: 'sample-5',
    title: 'Structural survey and digital twin of two bridges',
    buyer: 'Trafikverket',
    country: 'SE',
    valueEur: 410_000,
    daysLeft: 2,
    score: 47,
    procedure: 'Restricted procedure',
    cpv: [
      { code: '71300000', label: 'Engineering services' },
      { code: '71631000', label: 'Technical inspection services' },
    ],
    summary:
      'Inspection of two road bridges and a 3D model for long-term monitoring. Bidders must show three comparable infrastructure surveys from the last five years.',
  },
];

export function formatEur(value: number): string {
  return `EUR ${value.toLocaleString('en-GB')}`;
}

export function formatEurShort(value: number): string {
  return `${Math.round(value / 1000)}k`;
}

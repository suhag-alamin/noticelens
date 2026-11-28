import type { Cpv, TenderDto, TenderLanguage } from '@tenderlens/shared';
import { addDays, MOCK_NOW } from './util';

export const CPV_CATALOG: readonly Cpv[] = [
  { code: '72413000', label: 'Website design' },
  { code: '72212000', label: 'Application software development' },
  { code: '72262000', label: 'Software development services' },
  { code: '72267000', label: 'Software maintenance and repair' },
  { code: '72212200', label: 'Networking software development' },
  { code: '72224000', label: 'Project management consultancy' },
  { code: '72310000', label: 'Data processing services' },
  { code: '72322000', label: 'Data management services' },
  { code: '72510000', label: 'Computer management services' },
  { code: '48000000', label: 'Software packages' },
  { code: '79411000', label: 'General management consultancy' },
  { code: '71300000', label: 'Engineering services' },
  { code: '71631000', label: 'Technical inspection services' },
];

export const COUNTRIES: readonly { code: string; name: string }[] = [
  { code: 'DE', name: 'Germany' },
  { code: 'NL', name: 'Netherlands' },
  { code: 'FR', name: 'France' },
  { code: 'IT', name: 'Italy' },
  { code: 'ES', name: 'Spain' },
  { code: 'PL', name: 'Poland' },
  { code: 'AT', name: 'Austria' },
  { code: 'SE', name: 'Sweden' },
  { code: 'BE', name: 'Belgium' },
  { code: 'IE', name: 'Ireland' },
  { code: 'DK', name: 'Denmark' },
  { code: 'FI', name: 'Finland' },
];

const LANGUAGE_NAMES: Record<TenderLanguage, string> = {
  de: 'German',
  nl: 'Dutch',
  fr: 'French',
  it: 'Italian',
  es: 'Spanish',
  pl: 'Polish',
  en: 'English',
};

export function languageName(language: TenderLanguage): string {
  return LANGUAGE_NAMES[language];
}

export function countryName(code: string): string {
  return COUNTRIES.find((country) => country.code === code)?.name ?? code;
}

type Seed = readonly [
  id: string,
  language: TenderLanguage,
  titleOriginal: string,
  title: string,
  buyer: string,
  country: string,
  city: string,
  cpv: readonly [number, number],
  valueEur: number | null,
  daysLeft: number,
  procedure: string,
  summary: string | null,
  duration: string,
];

const OPEN = 'Open procedure';
const RESTRICTED = 'Restricted procedure';
const NEGOTIATED = 'Negotiated procedure';

const SEEDS: readonly Seed[] = [
  ['t01', 'de', 'Neugestaltung und Barrierefreiheitsprüfung des Stadtportals', 'Redesign and accessibility audit of the city web portal', 'Stadt Leipzig', 'DE', 'Leipzig', [0, 1], 180_000, 12, OPEN, 'The city wants a new public web portal and a WCAG 2.2 AA audit of the current one. Delivery in 14 months, content migration included.', '14 months'],
  ['t02', 'nl', 'Ontwikkeling van een webapplicatie voor burgerdiensten', 'Development of a citizen services web application', 'Gemeente Utrecht', 'NL', 'Utrecht', [1, 2], 240_000, 19, OPEN, 'A web application for permit requests and status tracking, integrated with the national identity login. Two-year contract with a one-year option.', '24 months + 12 option'],
  ['t03', 'de', 'Wartung der regionalen Tourismus-Website', 'Maintenance of the regional tourism website', 'Land Tirol', 'AT', 'Innsbruck', [3, 3], 60_000, 7, NEGOTIATED, 'Hosting, security updates and small feature work for the regional tourism site, with a monthly hours budget and a 24-hour fix window for critical bugs.', '36 months'],
  ['t04', 'fr', "Migration du framework frontend d'un intranet", 'Frontend framework migration for an intranet', 'Ministère de la Culture', 'FR', 'Paris', [4, 5], 95_000, 25, OPEN, 'Migration of a ten-year-old intranet frontend to a maintained framework, with a test suite and documentation. About 3,000 staff use it daily.', '8 months'],
  ['t05', 'es', 'Plataforma de gestión de datos abiertos', 'Open data management platform', 'Ayuntamiento de Valencia', 'ES', 'Valencia', [7, 6], 150_000, 21, OPEN, 'A platform to publish and manage the city open data catalogue, with APIs, dataset quality checks and a public developer portal.', '18 months'],
  ['t06', 'it', 'Sviluppo di un portale per i servizi ai cittadini', 'Development of a citizens services portal', 'Regione Lombardia', 'IT', 'Milano', [1, 0], 320_000, 30, RESTRICTED, 'A regional portal that brings together health, transport and tax services behind one login. Accessibility and multilingual content are mandatory.', '30 months'],
  ['t07', 'pl', 'Modernizacja systemu rejestracji wniosków', 'Modernisation of the application registration system', 'Urząd Miasta Gdańska', 'PL', 'Gdańsk', [1, 4], 110_000, 16, OPEN, 'Replace a legacy registration system for building permits with a web application and a public status page. Data migration from the old system is part of the scope.', '12 months'],
  ['t08', 'de', 'Analyseplattform für Verkehrsdaten', 'Analytics platform for traffic data', 'Verkehrsverbund Rhein-Ruhr', 'DE', 'Gelsenkirchen', [6, 7], 275_000, 14, OPEN, 'A data platform that combines ticketing, GTFS and sensor data with dashboards for planners. Must run in a German-hosted cloud.', '24 months'],
  ['t09', 'nl', 'Onderhoud en doorontwikkeling van het subsidieportaal', 'Maintenance and further development of the grants portal', 'Rijksdienst voor Ondernemend Nederland', 'NL', 'Den Haag', [3, 1], 420_000, 33, OPEN, 'Four-year framework agreement for maintenance, small changes and new modules of the national grants portal.', '48 months'],
  ['t10', 'fr', 'Refonte du site web du département', 'Redesign of the department website', 'Département de la Gironde', 'FR', 'Bordeaux', [0, 5], 130_000, 9, OPEN, 'New responsive website with a headless CMS, an accessibility statement and training for 40 editors.', '10 months'],
  ['t11', 'es', 'Auditoría de accesibilidad web de portales autonómicos', 'Web accessibility audit of regional portals', 'Junta de Andalucía', 'ES', 'Sevilla', [0, 10], 85_000, 4, NEGOTIATED, 'Audit of 25 regional portals against WCAG 2.2 AA with prioritised remediation plans and a re-test after fixes.', '9 months'],
  ['t12', 'it', 'Servizi di gestione dati sanitari', 'Health data management services', 'ASL Roma 1', 'IT', 'Roma', [7, 6], 560_000, 41, RESTRICTED, 'Data warehouse and reporting for regional health records, with strict requirements on data residency and certification.', '36 months'],
  ['t13', 'pl', 'Wdrożenie systemu zarządzania dokumentami', 'Rollout of a document management system', 'Ministerstwo Cyfryzacji', 'PL', 'Warszawa', [9, 5], 390_000, 27, OPEN, 'Supply and rollout of a document management system for 4,500 users, with integration to the national e-signature service.', '20 months'],
  ['t14', 'de', 'Entwicklung einer mobilen Bürger-App', 'Development of a mobile citizens app', 'Freie Hansestadt Bremen', 'DE', 'Bremen', [1, 2], 205_000, 18, OPEN, 'A cross-platform app for waste collection dates, issue reporting and city news. Backend APIs are provided by the city.', '12 months'],
  ['t15', 'nl', 'Dataplatform voor waterbeheer', 'Data platform for water management', 'Waterschap Rijn en IJssel', 'NL', 'Doetinchem', [6, 7], 310_000, 36, OPEN, 'Central platform for water level sensors, forecasts and open dashboards. Requires experience with time series databases.', '30 months'],
  ['t16', 'fr', 'Infogérance et exploitation de serveurs', 'Server hosting and operations', 'Ville de Lyon', 'FR', 'Lyon', [8, 3], 480_000, 22, OPEN, 'Managed hosting and 24/7 operations for 120 servers with ISO 27001 certified data centres in France.', '48 months'],
  ['t17', 'es', 'Desarrollo de una sede electrónica', 'Development of an e-government service portal', 'Diputación de Barcelona', 'ES', 'Barcelona', [1, 0], 265_000, 11, OPEN, 'Citizen-facing e-government portal for 80 municipalities, with a shared design system and WCAG 2.2 AA conformance.', '18 months'],
  ['t18', 'it', 'Manutenzione del sistema informativo regionale', 'Maintenance of the regional information system', 'Regione Emilia-Romagna', 'IT', 'Bologna', [3, 8], 190_000, 2, NEGOTIATED, 'Corrective and adaptive maintenance of the regional information system, with a 4-hour response time for severity-one incidents.', '24 months'],
  ['t19', 'pl', 'Aplikacja webowa do obsługi inwestorów', 'Web application for investor services', 'Urząd Marszałkowski Małopolski', 'PL', 'Kraków', [1, 0], 98_000, 24, OPEN, 'A web application where investors submit requests and track them, with a back office for 30 staff and English and Polish content.', '9 months'],
  ['t20', 'de', 'Betrieb und Weiterentwicklung eines Datenportals', 'Operation and development of a data portal', 'Statistisches Bundesamt', 'DE', 'Wiesbaden', [7, 3], 350_000, 29, OPEN, 'Run and extend the federal statistics data portal, including a new open API and automated quality reports.', '36 months'],
  ['t21', 'nl', 'Digitale toegankelijkheid van gemeentelijke websites', 'Digital accessibility for municipal websites', 'VNG Realisatie', 'NL', 'Den Haag', [0, 10], 140_000, 15, OPEN, 'Support 60 municipalities in meeting accessibility rules: audits, training and a shared component library.', '12 months'],
  ['t22', 'fr', 'Développement d’une application de gestion des subventions', 'Development of a grants management application', 'Région Occitanie', 'FR', 'Toulouse', [1, 5], 225_000, 6, RESTRICTED, 'Application to manage grant calls, applications and payments for the region, replacing three spreadsheets and a legacy tool.', '16 months'],
  ['t23', 'es', 'Servicios de consultoría de gestión de proyectos TIC', 'ICT project management consultancy', 'Gobierno de Aragón', 'ES', 'Zaragoza', [5, 10], 120_000, 38, OPEN, null, '24 months'],
  ['t24', 'it', 'Realizzazione di un sistema di prenotazione online', 'Online booking system', 'Comune di Bologna', 'IT', 'Bologna', [1, 4], 75_000, 13, OPEN, null, '10 months'],
  ['t25', 'pl', 'Usługi utrzymania serwisów internetowych', 'Website maintenance services', 'Narodowy Fundusz Zdrowia', 'PL', 'Warszawa', [3, 0], 52_000, 10, OPEN, 'Maintenance of 12 public websites: security patches, content support and a monthly report. Fixed monthly fee.', '24 months'],
  ['t26', 'de', 'Inspektion und digitaler Zwilling zweier Brücken', 'Inspection and digital twin of two bridges', 'Autobahn GmbH des Bundes', 'DE', 'Hannover', [11, 12], 410_000, 3, RESTRICTED, 'Inspection of two road bridges and a 3D model for long-term monitoring. Bidders must show three comparable infrastructure surveys.', '18 months'],
  ['t27', 'nl', 'Softwarepakket voor sociaal domein', 'Software package for the social domain', 'Gemeente Rotterdam', 'NL', 'Rotterdam', [9, 1], 640_000, 45, OPEN, 'Standard software for social support case management, including migration of 80,000 case files and a 5-year licence.', '60 months'],
  ['t28', 'fr', 'Accompagnement à la transformation numérique', 'Digital transformation consultancy', 'Métropole de Lille', 'FR', 'Lille', [10, 5], 160_000, 31, OPEN, null, '18 months'],
  ['t29', 'es', 'Plataforma de participación ciudadana', 'Citizen participation platform', 'Ayuntamiento de Madrid', 'ES', 'Madrid', [1, 0], 175_000, 20, OPEN, 'Open source participation platform for budgets and proposals, hosted in Spain, with moderation tools and accessibility conformance.', '24 months'],
  ['t30', 'it', 'Servizi di sviluppo software per il portale turistico', 'Software development for the tourism portal', 'Regione Toscana', 'IT', 'Firenze', [2, 0], 115_000, 17, OPEN, 'Development of new features for the regional tourism portal: booking widgets, map layers and multilingual editorial tools.', '14 months'],
];

function cpvAt(index: number): Cpv {
  const entry = CPV_CATALOG[index];
  if (!entry) throw new Error(`Unknown CPV index ${index}`);
  return entry;
}

function toTender(seed: Seed, order: number): TenderDto {
  const [id, language, titleOriginal, title, buyer, country, city, cpv, valueEur, daysLeft, procedure, summary, duration] =
    seed;
  const isReady = summary !== null;
  return {
    id,
    tedNumber: `${640000 + order * 37}-2026`,
    title,
    titleOriginal,
    language,
    buyer: { name: buyer, country, city },
    cpv: [cpvAt(cpv[0]), cpvAt(cpv[1])],
    valueEur,
    procedure,
    lots: order % 4 === 0 ? 2 : 1,
    publishedAt: addDays(MOCK_NOW, -(3 + (order % 9))),
    deadline: addDays(MOCK_NOW, daysLeft),
    tedUrl: `https://ted.europa.eu/en/notice/-/detail/${640000 + order * 37}-2026`,
    aiStatus: isReady ? 'ready' : 'pending',
    summary,
    scope: isReady ? 'Design, build and hand over the solution with training and documentation.' : null,
    duration: isReady ? duration : null,
    awardCriteria: isReady ? 'Quality 60, price 40' : null,
  };
}

export const TENDERS: readonly TenderDto[] = SEEDS.map(toTender);

export function getTender(id: string): TenderDto | undefined {
  return TENDERS.find((tender) => tender.id === id);
}

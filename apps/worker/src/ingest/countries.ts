const ALPHA3_TO_ALPHA2: Readonly<Record<string, string>> = {
  AUT: 'AT',
  BEL: 'BE',
  BGR: 'BG',
  HRV: 'HR',
  CYP: 'CY',
  CZE: 'CZ',
  DNK: 'DK',
  EST: 'EE',
  FIN: 'FI',
  FRA: 'FR',
  DEU: 'DE',
  GRC: 'GR',
  HUN: 'HU',
  IRL: 'IE',
  ITA: 'IT',
  LVA: 'LV',
  LTU: 'LT',
  LUX: 'LU',
  MLT: 'MT',
  NLD: 'NL',
  POL: 'PL',
  PRT: 'PT',
  ROU: 'RO',
  SVK: 'SK',
  SVN: 'SI',
  ESP: 'ES',
  SWE: 'SE',
  ISL: 'IS',
  LIE: 'LI',
  NOR: 'NO',
  CHE: 'CH',
  GBR: 'GB',
  ALB: 'AL',
  BIH: 'BA',
  MKD: 'MK',
  MNE: 'ME',
  SRB: 'RS',
  TUR: 'TR',
  UKR: 'UA',
  MDA: 'MD',
  XKX: 'XK',
  EUR: 'EU',
};

const ALPHA2_TO_ALPHA3: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(ALPHA3_TO_ALPHA2).map(([alpha3, alpha2]) => [alpha2, alpha3]),
);

const ALPHA3_TO_ALPHA2_ISO639: Readonly<Record<string, string>> = {
  BUL: 'bg',
  SPA: 'es',
  CES: 'cs',
  DAN: 'da',
  DEU: 'de',
  EST: 'et',
  ELL: 'el',
  ENG: 'en',
  FRA: 'fr',
  GLE: 'ga',
  HRV: 'hr',
  ITA: 'it',
  LAV: 'lv',
  LIT: 'lt',
  HUN: 'hu',
  MLT: 'mt',
  NLD: 'nl',
  POL: 'pl',
  POR: 'pt',
  RON: 'ro',
  SLK: 'sk',
  SLV: 'sl',
  FIN: 'fi',
  SWE: 'sv',
  NOR: 'no',
  ISL: 'is',
  NOB: 'nb',
  TUR: 'tr',
  UKR: 'uk',
  SRP: 'sr',
  MKD: 'mk',
  ALB: 'sq',
  BOS: 'bs',
};

export function countryAlpha3ToAlpha2(code: string): string | null {
  return ALPHA3_TO_ALPHA2[code.toUpperCase()] ?? null;
}

export function countryAlpha2ToAlpha3(code: string): string | null {
  return ALPHA2_TO_ALPHA3[code.toUpperCase()] ?? null;
}

export function languageAlpha3ToAlpha2(code: string): string | null {
  return ALPHA3_TO_ALPHA2_ISO639[code.toUpperCase()] ?? null;
}

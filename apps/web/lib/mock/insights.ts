import type { InsightsDto } from '@noticelens/shared';

const WEEKS = ['W41', 'W42', 'W43', 'W44', 'W45', 'W46', 'W47', 'W48'] as const;
const NOTICES = [212, 238, 225, 261, 249, 283, 270, 296] as const;
const RELEVANT = [38, 44, 41, 52, 47, 58, 55, 63] as const;
const DEADLINE_DAYS = [31, 29, 33, 30, 28, 32, 30, 27] as const;

export const INSIGHTS: InsightsDto = {
  perWeek: WEEKS.map((week, index) => ({
    week,
    notices: NOTICES[index] ?? 0,
    relevant: RELEVANT[index] ?? 0,
  })),
  topBuyers: [
    { name: 'Bundesagentur für Arbeit', count: 14 },
    { name: 'Stadt Leipzig', count: 11 },
    { name: 'Gemeente Utrecht', count: 9 },
    { name: 'Regione Lombardia', count: 8 },
    { name: 'Ministère de la Culture', count: 7 },
    { name: 'Land Tirol', count: 6 },
  ],
  topCountries: [
    { name: 'Germany', count: 412 },
    { name: 'France', count: 301 },
    { name: 'Netherlands', count: 187 },
    { name: 'Italy', count: 164 },
    { name: 'Spain', count: 142 },
    { name: 'Poland', count: 118 },
  ],
  valueDistribution: [
    { name: '< 50k', count: 96 },
    { name: '50 to 100k', count: 148 },
    { name: '100 to 250k', count: 187 },
    { name: '250 to 500k', count: 112 },
    { name: '> 500k', count: 64 },
  ],
  procedureTypes: [
    { name: 'Open', count: 612 },
    { name: 'Restricted', count: 143 },
    { name: 'Negotiated', count: 87 },
    { name: 'Other', count: 31 },
  ],
  daysToDeadline: WEEKS.map((week, index) => ({ week, days: DEADLINE_DAYS[index] ?? 0 })),
};

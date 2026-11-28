export interface WeeklyPoint {
  week: string;
  notices: number;
  relevant: number;
}

export interface NamedCount {
  name: string;
  count: number;
}

export interface InsightsDto {
  perWeek: WeeklyPoint[];
  topBuyers: NamedCount[];
  topCountries: NamedCount[];
  valueDistribution: NamedCount[];
  procedureTypes: NamedCount[];
  daysToDeadline: { week: string; days: number }[];
}

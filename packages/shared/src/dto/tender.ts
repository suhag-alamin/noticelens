export type TenderLanguage = 'de' | 'nl' | 'fr' | 'it' | 'es' | 'pl' | 'en';
export type AiStatus = 'ready' | 'pending';
export type MatchStatus = 'new' | 'seen' | 'saved' | 'dismissed';
export type RequirementState = 'met' | 'unclear' | 'not-met';

export interface Cpv {
  code: string;
  label: string;
}

export interface Buyer {
  name: string;
  country: string;
  city: string;
}

export interface TenderDto {
  id: string;
  tedNumber: string;
  title: string;
  titleOriginal: string;
  language: TenderLanguage;
  buyer: Buyer;
  cpv: Cpv[];
  valueEur: number | null;
  procedure: string;
  lots: number;
  publishedAt: string;
  deadline: string;
  tedUrl: string;
  aiStatus: AiStatus;
  summary: string | null;
  scope: string | null;
  duration: string | null;
  awardCriteria: string | null;
}

export interface Passage {
  id: string;
  section: string;
  original: string;
  translation: string;
}

export interface RequirementDto {
  id: string;
  text: string;
  state: RequirementState;
  note: string;
  passageId: string | null;
}

export interface ScoreBreakdownDto {
  semantic: number;
  cpv: number;
  country: number;
  value: number;
  keywords: number;
}

export interface MatchReason {
  text: string;
  quote: string;
  passageId: string | null;
}

export interface MatchDto {
  id: string;
  tenderId: string;
  profileId: string;
  score: number;
  breakdown: ScoreBreakdownDto;
  reasons: MatchReason[];
  aiChecked: boolean;
  status: MatchStatus;
}

export interface FeedItemDto {
  tender: TenderDto;
  match: MatchDto;
}

export interface BidAssistDto {
  recommendation: 'bid' | 'maybe' | 'no-bid';
  strengths: string[];
  gaps: string[];
  risks: string[];
  effort: string;
}

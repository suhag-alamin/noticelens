import type {
  BidAssistDto,
  FeedItemDto,
  MatchDto,
  MatchStatus,
  Passage,
  RequirementDto,
  RequirementState,
  TenderDto,
} from '@noticelens/shared';
import { buildPassages } from './passages';
import { getTender, TENDERS } from './tenders';
import { clamp, daysUntil, must } from './util';

const PROFILE1_SCORES: Record<string, number> = {
  t01: 91,
  t02: 86,
  t03: 74,
  t04: 68,
  t05: 55,
  t06: 79,
  t07: 72,
  t08: 38,
  t09: 83,
  t10: 88,
  t11: 81,
  t12: 31,
  t13: 52,
  t14: 77,
  t15: 35,
  t16: 44,
  t17: 84,
  t18: 61,
  t19: 75,
  t20: 49,
  t21: 85,
  t22: 70,
  t23: 42,
  t24: 66,
  t25: 71,
  t26: 22,
  t27: 46,
  t28: 57,
  t29: 82,
  t30: 73,
};

const STATUS_OVERRIDES: Record<string, MatchStatus> = {
  t02: 'saved',
  t10: 'saved',
  t17: 'saved',
  t21: 'saved',
  t03: 'saved',
  t09: 'saved',
  t05: 'seen',
  t06: 'seen',
  t14: 'seen',
  t26: 'dismissed',
};

function scoreFor(tenderId: string, profileId: string, index: number): number {
  const base = must(PROFILE1_SCORES[tenderId], `score for ${tenderId}`);
  if (profileId === 'p1') return base;
  return clamp(100 - base + ((index * 7) % 23) - 8, 8, 94);
}

function buildMatch(tender: TenderDto, profileId: string, index: number): MatchDto {
  const score = scoreFor(tender.id, profileId, index);
  const passages = buildPassages(tender.id, tender.language);
  const [scope, eligibility] = passages;
  const semantic = clamp(score + ((index * 3) % 9) - 4, 5, 99);
  return {
    id: `m-${profileId}-${tender.id}`,
    tenderId: tender.id,
    profileId,
    score,
    breakdown: {
      semantic,
      cpv: score >= 60 ? 100 : 40,
      country: index % 5 === 0 ? 50 : 100,
      value: tender.valueEur !== null && tender.valueEur > 400_000 ? 0 : 100,
      keywords: clamp(score - 12 + ((index * 5) % 11), 5, 98),
    },
    reasons: [
      {
        text: `The scope matches your ${profileId === 'p1' ? 'web development and accessibility' : 'data platform'} services.`,
        quote: must(scope, 'scope passage').translation,
        passageId: must(scope, 'scope passage').id,
      },
      {
        text: 'The buyer asks for public sector references, which you list in your profile.',
        quote: must(eligibility, 'eligibility passage').translation,
        passageId: must(eligibility, 'eligibility passage').id,
      },
    ],
    aiChecked: score >= 60 && tender.aiStatus === 'ready',
    status: STATUS_OVERRIDES[tender.id] ?? 'new',
  };
}

export function getMatches(profileId: string): MatchDto[] {
  return TENDERS.map((tender, index) => buildMatch(tender, profileId, index));
}

export function getFeed(profileId: string): FeedItemDto[] {
  return TENDERS.map((tender, index) => ({ tender, match: buildMatch(tender, profileId, index) }));
}

export function getFeedItem(tenderId: string, profileId: string): FeedItemDto | undefined {
  const index = TENDERS.findIndex((tender) => tender.id === tenderId);
  const tender = getTender(tenderId);
  if (!tender || index < 0) return undefined;
  return { tender, match: buildMatch(tender, profileId, index) };
}

export function getPassages(tender: TenderDto): Passage[] {
  return buildPassages(tender.id, tender.language);
}

const REQUIREMENT_TEXTS: readonly {
  text: string;
  note: Record<RequirementState, string>;
  passage: 0 | 1 | 2;
}[] = [
  {
    text: 'Delivery of the solution with training and documentation',
    note: {
      met: 'Your profile lists delivery with training.',
      unclear: 'Training is not mentioned in your profile.',
      'not-met': 'No delivery experience found.',
    },
    passage: 0,
  },
  {
    text: 'Two public sector references from the last 3 years',
    note: {
      met: 'Stadt Dresden and Landkreis Harz are in your profile.',
      unclear: 'Public sector is in your sectors. Confirm the dates.',
      'not-met': 'No public sector references found.',
    },
    passage: 1,
  },
  {
    text: 'WCAG 2.2 AA conformance',
    note: {
      met: 'Your profile lists accessibility audits.',
      unclear: 'Accessibility is not stated in your profile.',
      'not-met': 'No accessibility experience found.',
    },
    passage: 0,
  },
  {
    text: 'ISO 27001 certified hosting partner',
    note: {
      met: 'You hold ISO 27001.',
      unclear: 'Your hosting partner is not named.',
      'not-met': 'No certification found.',
    },
    passage: 1,
  },
  {
    text: 'Project management in the buyer language',
    note: {
      met: 'You deliver in this language.',
      unclear: 'Language skills are not stated in detail.',
      'not-met': 'The buyer language is not in your profile.',
    },
    passage: 2,
  },
];

export function getRequirements(tender: TenderDto, score: number): RequirementDto[] {
  const states: RequirementState[] =
    score >= 80
      ? ['met', 'met', 'met', 'met', 'unclear']
      : score >= 50
        ? ['met', 'unclear', 'met', 'unclear', 'not-met']
        : ['unclear', 'not-met', 'not-met', 'unclear', 'not-met'];
  return REQUIREMENT_TEXTS.map((entry, index) => {
    const state = must(states[index], 'requirement state');
    return {
      id: `${tender.id}-r${index + 1}`,
      text: entry.text,
      state,
      note: entry.note[state],
      passageId: `${tender.id}-p${entry.passage + 1}`,
    };
  });
}

export function getBidAssist(score: number): BidAssistDto {
  if (score >= 75) {
    return {
      recommendation: 'bid',
      strengths: [
        'Scope matches two core services',
        'Value is inside your range',
        'Two relevant public sector references',
      ],
      gaps: ['Buyer language project management is not confirmed'],
      risks: [
        'Fixed price with a 14 month delivery window',
        'Content migration effort is not sized in the notice',
      ],
      effort: 'About 5 working days to prepare the bid',
    };
  }
  if (score >= 50) {
    return {
      recommendation: 'maybe',
      strengths: ['Partial overlap with your services'],
      gaps: ['Reference requirement is unclear', 'Certification is not confirmed'],
      risks: ['Competition is likely strong for this scope'],
      effort: 'About 8 working days, partly to close gaps',
    };
  }
  return {
    recommendation: 'no-bid',
    strengths: ['Buyer is in a country you serve'],
    gaps: ['Core service does not match', 'Value is outside your range'],
    risks: ['High effort for a low chance of winning'],
    effort: 'Not recommended',
  };
}

export function formatDaysLeftFor(tender: TenderDto): number {
  return daysUntil(tender.deadline);
}

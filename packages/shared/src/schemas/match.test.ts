import { describe, expect, it } from 'vitest';
import {
  feedQuerySchema,
  jobKeySchema,
  judgeBudgetKey,
  judgeJobKey,
  matchFeedbackSchema,
  matchJudgeOutputSchema,
  matchProfileJobKey,
  updateMatchStatusSchema,
  utcDay,
} from '../index';

const PROFILE_ID = crypto.randomUUID();

describe('feedQuerySchema', () => {
  it('applies defaults', () => {
    const parsed = feedQuerySchema.parse({ profileId: PROFILE_ID });
    expect(parsed).toMatchObject({ mode: 'keyword', sort: 'score', limit: 20, country: [], cpv: [] });
  });

  it('accepts comma separated and repeated lists', () => {
    expect(feedQuerySchema.parse({ profileId: PROFILE_ID, country: 'de,at' }).country).toEqual([
      'DE',
      'AT',
    ]);
    expect(feedQuerySchema.parse({ profileId: PROFILE_ID, cpv: ['72', '7222'] }).cpv).toEqual([
      '72',
      '7222',
    ]);
  });

  it('rejects a missing profile, a bad sort and an oversized limit', () => {
    expect(feedQuerySchema.safeParse({}).success).toBe(false);
    expect(feedQuerySchema.safeParse({ profileId: PROFILE_ID, sort: 'random' }).success).toBe(false);
    expect(feedQuerySchema.safeParse({ profileId: PROFILE_ID, limit: '101' }).success).toBe(false);
    expect(feedQuerySchema.safeParse({ profileId: PROFILE_ID, minScore: '120' }).success).toBe(false);
  });
});

describe('judge output', () => {
  it('requires one to four quoted reasons and a bounded confidence', () => {
    const reason = { text: 'Matches web services', quote: 'website redesign' };
    expect(
      matchJudgeOutputSchema.safeParse({ relevant: true, confidence: 0.8, reasons: [reason] }).success,
    ).toBe(true);
    expect(
      matchJudgeOutputSchema.safeParse({ relevant: true, confidence: 1.2, reasons: [reason] }).success,
    ).toBe(false);
    expect(
      matchJudgeOutputSchema.safeParse({ relevant: true, confidence: 0.5, reasons: [] }).success,
    ).toBe(false);
    expect(
      matchJudgeOutputSchema.safeParse({
        relevant: true,
        confidence: 0.5,
        reasons: Array.from({ length: 5 }, () => reason),
      }).success,
    ).toBe(false);
  });
});

describe('bodies and keys', () => {
  it('limits status and vote values', () => {
    expect(updateMatchStatusSchema.safeParse({ status: 'saved' }).success).toBe(true);
    expect(updateMatchStatusSchema.safeParse({ status: 'new' }).success).toBe(false);
    expect(matchFeedbackSchema.safeParse({ vote: -1, comment: 'off topic' }).success).toBe(true);
    expect(matchFeedbackSchema.safeParse({ vote: 0 }).success).toBe(false);
  });

  it('builds deterministic keys that satisfy the job key rules', () => {
    const id = crypto.randomUUID();
    expect(jobKeySchema.safeParse(matchProfileJobKey(id)).success).toBe(true);
    expect(jobKeySchema.safeParse(judgeJobKey(id)).success).toBe(true);
    expect(matchProfileJobKey(id)).toBe(matchProfileJobKey(id));
  });

  it('keys the judge budget by profile and UTC day', () => {
    expect(utcDay(new Date('2026-12-14T23:59:59Z'))).toBe('2026-12-14');
    expect(judgeBudgetKey('p1', '2026-12-14')).toBe('judge:budget:p1:2026-12-14');
  });
});

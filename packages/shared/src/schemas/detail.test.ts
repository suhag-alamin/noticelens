import { describe, expect, it } from 'vitest';
import {
  bidAssistJobKey,
  bidAssistOutputSchema,
  checklistJobKey,
  checklistOutputSchema,
  decisionBodySchema,
  detailQuerySchema,
  tenderEventSchema,
  tenderWaitersKey,
} from './detail';

const PV = '0195f3f0-0000-7000-8000-000000000001';
const PV2 = '0195f3f0-0000-7000-8000-000000000002';
const TV = '0195f3f0-0000-7000-8000-0000000000a1';
const TV2 = '0195f3f0-0000-7000-8000-0000000000a2';

describe('detail job keys', () => {
  it('changes the checklist key with the profile version and the tender version', () => {
    expect(checklistJobKey(PV, TV)).not.toBe(checklistJobKey(PV2, TV));
    expect(checklistJobKey(PV, TV)).not.toBe(checklistJobKey(PV, TV2));
    expect(checklistJobKey(PV, TV)).toBe(checklistJobKey(PV, TV));
  });

  it('keeps checklist and bid assist keys apart and valid as job ids', () => {
    expect(bidAssistJobKey(PV, TV)).not.toBe(checklistJobKey(PV, TV));
    expect(bidAssistJobKey(PV, TV)).toMatch(/^[A-Za-z0-9_.-]+$/);
  });

  it('scopes the summary waiters set by prefix and tender version', () => {
    expect(tenderWaitersKey('nl', TV)).toBe(`nl:tender-waiters:${TV}`);
  });
});

describe('checklistOutputSchema', () => {
  it('accepts met, unclear and not_met items', () => {
    const parsed = checklistOutputSchema.safeParse({
      items: [
        { requirementId: 'r1', status: 'met', explanation: 'ISO 27001 is listed.' },
        { requirementId: 'r2', status: 'unclear', explanation: 'No turnover given.' },
        { requirementId: 'r3', status: 'not_met', explanation: 'No such certificate.' },
      ],
    });
    expect(parsed.success).toBe(true);
  });

  it('rejects an unknown status and extra keys', () => {
    expect(
      checklistOutputSchema.safeParse({ items: [{ requirementId: 'r1', status: 'maybe', explanation: 'x' }] })
        .success,
    ).toBe(false);
    expect(
      checklistOutputSchema.safeParse({
        items: [{ requirementId: 'r1', status: 'met', explanation: 'x', quote: 'y' }],
      }).success,
    ).toBe(false);
  });
});

describe('bidAssistOutputSchema', () => {
  const base = {
    choice: 'bid',
    strengths: [{ text: 'Strong match', quote: null }],
    gaps: [],
    risks: [{ text: 'Short deadline', quote: 'Deadline 10 January' }],
    effort: 'medium',
    rationale: 'Good fit.',
  };

  it('accepts items with and without a quote', () => {
    expect(bidAssistOutputSchema.safeParse(base).success).toBe(true);
  });

  it('rejects an unknown choice or effort', () => {
    expect(bidAssistOutputSchema.safeParse({ ...base, choice: 'yes' }).success).toBe(false);
    expect(bidAssistOutputSchema.safeParse({ ...base, effort: 'huge' }).success).toBe(false);
  });
});

describe('request schemas', () => {
  it('requires a decision from the bid choices and caps the reason', () => {
    expect(decisionBodySchema.safeParse({ decision: 'no_bid', reason: 'Too far' }).success).toBe(true);
    expect(decisionBodySchema.safeParse({ decision: 'skip', reason: '' }).success).toBe(false);
    expect(decisionBodySchema.safeParse({ decision: 'bid', reason: 'x'.repeat(2_001) }).success).toBe(false);
  });

  it('takes an optional profile id for the detail query', () => {
    expect(detailQuerySchema.safeParse({}).success).toBe(true);
    expect(detailQuerySchema.safeParse({ profileId: 'nope' }).success).toBe(false);
  });
});

describe('tenderEventSchema', () => {
  it('accepts a summary event', () => {
    expect(
      tenderEventSchema.safeParse({ type: 'tender', workspaceId: PV, tenderId: TV, kind: 'summary' }).success,
    ).toBe(true);
  });
});

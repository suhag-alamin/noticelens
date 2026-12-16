import { describe, expect, it } from 'vitest';
import {
  toBidAssistResult,
  toDetailPassages,
  toDetailRequirements,
  toReasons,
} from './detail-mapper';

const chunks = [
  { id: 'c1', section: 'description', content: 'Tenderers must hold ISO 27001 certification.' },
  { id: 'c2', section: 'lots', content: 'The contract runs for 24 months.' },
];
const requirements = [
  { id: 'r1', text: 'ISO 27001', category: 'certification' as const, mandatory: true, quote: 'must hold ISO 27001' },
  { id: 'r2', text: 'Duration', category: 'other' as const, mandatory: false, quote: 'quote not in any passage' },
];

describe('toDetailPassages', () => {
  it('exposes id, section and text', () => {
    expect(toDetailPassages(chunks)[0]).toEqual({
      id: 'c1',
      section: 'description',
      text: 'Tenderers must hold ISO 27001 certification.',
    });
  });
});

describe('toDetailRequirements', () => {
  it('maps checklist statuses and locates the passage of each quote', () => {
    const result = toDetailRequirements(
      requirements,
      {
        promptVersion: 'v1',
        items: [{ requirementId: 'r1', status: 'not_met', explanation: 'No certificate.' }],
      },
      chunks,
    );

    expect(result[0]).toMatchObject({ id: 'r1', state: 'not-met', note: 'No certificate.', passageId: 'c1' });
    expect(result[1]).toMatchObject({ id: 'r2', state: null, note: null, passageId: null });
  });

  it('leaves state empty while the checklist is not ready', () => {
    expect(toDetailRequirements(requirements, null, chunks).every((entry) => entry.state === null)).toBe(true);
  });
});

describe('toReasons', () => {
  it('adds the passage of each judge quote', () => {
    const reasons = toReasons(
      {
        relevant: true,
        confidence: 0.9,
        promptVersion: 'v1',
        reasons: [{ text: 'Fits', quote: 'runs for 24 months' }],
      },
      chunks,
    );

    expect(reasons).toEqual([{ text: 'Fits', quote: 'runs for 24 months', passageId: 'c2' }]);
  });

  it('returns no reasons without a judgement', () => {
    expect(toReasons(null, chunks)).toEqual([]);
  });
});

describe('toBidAssistResult', () => {
  it('keeps null quotes and locates the others', () => {
    const result = toBidAssistResult(
      {
        choice: 'maybe',
        strengths: [{ text: 'Holds the certificate', quote: null }],
        gaps: [],
        risks: [{ text: 'Long contract', quote: 'runs for 24 months' }],
        effort: 'high',
        rationale: 'Needs staff.',
        promptVersion: 'v1',
      },
      chunks,
    );

    expect(result.choice).toBe('maybe');
    expect(result.strengths[0]).toEqual({ text: 'Holds the certificate', quote: null, passageId: null });
    expect(result.risks[0]).toMatchObject({ passageId: 'c2' });
    expect(result).not.toHaveProperty('promptVersion');
  });
});

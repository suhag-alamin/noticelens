import { describe, expect, it } from 'vitest';
import { dropUngrounded, isGrounded, locatePassage, normalizeForGrounding } from './grounding';

const SOURCE = 'Tenderers must hold   ISO 9001\ncertification and 3 years of experience.';

describe('normalizeForGrounding', () => {
  it('lowercases and collapses whitespace', () => {
    expect(normalizeForGrounding('  A\n\tB   C ')).toBe('a b c');
  });
});

describe('isGrounded', () => {
  it('finds a quote after normalization', () => {
    expect(isGrounded('must hold iso 9001 certification', SOURCE)).toBe(true);
  });

  it('rejects an empty or invented quote', () => {
    expect(isGrounded('', SOURCE)).toBe(false);
    expect(isGrounded('must hold ISO 14001', SOURCE)).toBe(false);
  });
});

describe('dropUngrounded', () => {
  it('drops items whose quote is not in the source and counts them', () => {
    const items = [
      { id: 'a', quote: 'ISO 9001 certification' },
      { id: 'b', quote: 'a fabricated quote' },
    ];
    const result = dropUngrounded(items, SOURCE);
    expect(result.kept.map((item) => item.id)).toEqual(['a']);
    expect(result.dropped).toBe(1);
  });
});

describe('locatePassage', () => {
  const passages = [
    { id: 'a', content: 'Scope of the contract covers hosting.' },
    { id: 'b', content: 'Tenderers must hold   ISO 9001\ncertification.' },
  ];

  it('returns the first passage that holds the quote after normalization', () => {
    expect(locatePassage('must hold iso 9001 certification', passages)).toBe('b');
  });

  it('returns null for an empty or missing quote', () => {
    expect(locatePassage('', passages)).toBeNull();
    expect(locatePassage('ISO 14001', passages)).toBeNull();
  });
});

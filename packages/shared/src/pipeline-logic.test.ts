import { describe, expect, it } from 'vitest';
import { handleOf, needsRebalance, parseMentions, positionBetween } from './pipeline-logic';

describe('positionBetween', () => {
  it('returns 0 for an empty column', () => {
    expect(positionBetween(null, null)).toBe(0);
  });

  it('goes one step after the tail', () => {
    expect(positionBetween(4, null)).toBe(5);
  });

  it('goes one step before the head', () => {
    expect(positionBetween(null, 2)).toBe(1);
  });

  it('takes the midpoint between neighbours', () => {
    expect(positionBetween(1, 2)).toBe(1.5);
    expect(positionBetween(-3, 5)).toBe(1);
  });
});

describe('needsRebalance', () => {
  it('flags gaps below the threshold only', () => {
    expect(needsRebalance(1, 1 + 1e-7)).toBe(true);
    expect(needsRebalance(1, 2)).toBe(false);
    expect(needsRebalance(null, 2)).toBe(false);
  });
});

describe('handleOf', () => {
  it('lowercases the email local part', () => {
    expect(handleOf('Ana.Krause@Nordlicht.example')).toBe('ana.krause');
  });
});

describe('parseMentions', () => {
  const members = [
    { id: 'u1', handle: 'ana' },
    { id: 'u2', handle: 'jonas.weber' },
    { id: 'u3', handle: 'mira' },
  ];

  it('resolves handles to member ids', () => {
    expect(parseMentions('hi @ana and @jonas.weber', members, 'u9')).toEqual(['u1', 'u2']);
  });

  it('dedupes, ignores unknown handles and the author', () => {
    expect(parseMentions('@ana @ana @ghost @mira', members, 'u3')).toEqual(['u1']);
  });

  it('is case insensitive and tolerates trailing punctuation', () => {
    expect(parseMentions('Thanks @Ana, see @JONAS.WEBER.', members, 'u9')).toEqual(['u1', 'u2']);
  });

  it('does not treat an email address as a mention', () => {
    expect(parseMentions('mail ana@example.com', members, 'u9')).toEqual([]);
  });

  it('matches a mention at the start of a line', () => {
    expect(parseMentions('@mira\n@ana', members, 'u9')).toEqual(['u3', 'u1']);
  });

  it('keeps the first member when two share a handle', () => {
    const dup = [
      { id: 'a', handle: 'sam' },
      { id: 'b', handle: 'sam' },
    ];
    expect(parseMentions('@sam', dup, 'x')).toEqual(['a']);
  });
});

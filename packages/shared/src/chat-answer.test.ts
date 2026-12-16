import { describe, expect, it } from 'vitest';
import { isGrounded } from './grounding';
import {
  CHAT_REFUSAL_TEXT,
  buildChatHistory,
  isRefusalAnswer,
  mapCitations,
  suggestedQuestions,
  type ChatChunk,
} from './chat-answer';

const CHUNKS: ChatChunk[] = [
  {
    id: 'c1',
    section: 'description',
    content:
      'The buyer wants a new case management system. Delivery includes training and documentation.',
  },
  {
    id: 'c2',
    section: 'criteria',
    content:
      'Award criteria: quality 60 percent, price 40 percent. Bids are scored by an evaluation panel.',
  },
  { id: 'c3', section: 'conditions', content: 'Bidders must hold ISO 9001 certification.' },
];

describe('mapCitations', () => {
  it('maps markers to chunk ids in order of first appearance', () => {
    const answer =
      'Quality counts for 60 percent and price for 40 percent [2]. ISO 9001 is required [3].';
    const citations = mapCitations(answer, CHUNKS);
    expect(citations.map((c) => [c.n, c.passageId, c.section])).toEqual([
      [2, 'c2', 'criteria'],
      [3, 'c3', 'conditions'],
    ]);
  });

  it('drops markers that point to a chunk that was not in the prompt', () => {
    const citations = mapCitations('Yes [1]. Also maybe [9] and [0].', CHUNKS);
    expect(citations.map((c) => c.n)).toEqual([1]);
  });

  it('keeps one citation for a repeated marker', () => {
    const citations = mapCitations('Training is included [1]. Documentation too [1].', CHUNKS);
    expect(citations).toHaveLength(1);
  });

  it('reads grouped markers', () => {
    const citations = mapCitations('Both apply [1, 3].', CHUNKS);
    expect(citations.map((c) => c.n)).toEqual([1, 3]);
  });

  it('quotes the sentence of the chunk that matches the claim, and the quote is grounded', () => {
    const citations = mapCitations('Bids are scored by an evaluation panel [2].', CHUNKS);
    expect(citations[0]?.quote).toBe('Bids are scored by an evaluation panel.');
    for (const citation of citations) {
      expect(isGrounded(citation.quote, CHUNKS[1]?.content ?? '')).toBe(true);
    }
  });

  it('falls back to the first sentence and caps the quote length', () => {
    const long = `${'word '.repeat(100)}end.`;
    const citations = mapCitations('Unrelated claim [1].', [
      { id: 'x', section: 's', content: long },
    ]);
    expect(citations[0]?.quote.length).toBeLessThanOrEqual(240);
    expect(isGrounded(citations[0]?.quote ?? '', long)).toBe(true);
  });

  it('uses the previous sentence when the marker follows the full stop', () => {
    const citations = mapCitations('Bids are scored by an evaluation panel. [2]', CHUNKS);
    expect(citations[0]?.quote).toBe('Bids are scored by an evaluation panel.');
  });

  it('returns nothing when the answer has no markers', () => {
    expect(mapCitations('No markers here.', CHUNKS)).toEqual([]);
  });
});

describe('isRefusalAnswer', () => {
  it('detects the refusal phrase regardless of case and spacing', () => {
    expect(isRefusalAnswer('The   notice does not say.')).toBe(true);
    expect(isRefusalAnswer('the notice does not say what the budget is')).toBe(true);
  });

  it('does not flag a normal answer', () => {
    expect(isRefusalAnswer('The contract runs for 24 months [1].')).toBe(false);
  });

  it('flags the stored refusal text', () => {
    expect(isRefusalAnswer(CHAT_REFUSAL_TEXT)).toBe(true);
  });
});

describe('buildChatHistory', () => {
  it('keeps the last six messages, oldest first', () => {
    const messages = Array.from({ length: 9 }, (_, index) => ({
      role: index % 2 === 0 ? ('user' as const) : ('assistant' as const),
      text: `m${index}`,
    }));
    const history = buildChatHistory(messages);
    expect(history.split('\n')).toHaveLength(6);
    expect(history.startsWith('user: m3')).toBe(false);
    expect(history.split('\n')[0]).toBe('assistant: m3');
    expect(history.split('\n')[5]).toBe('user: m8');
  });

  it('returns a marker for an empty history', () => {
    expect(buildChatHistory([])).toBe('none');
  });
});

describe('suggestedQuestions', () => {
  it('always returns three or four distinct questions', () => {
    const empty = suggestedQuestions({
      duration: null,
      awardCriteria: null,
      keyDates: [],
      eligibility: [],
    });
    expect(empty.length).toBeGreaterThanOrEqual(3);
    expect(empty.length).toBeLessThanOrEqual(4);
    expect(new Set(empty).size).toBe(empty.length);
  });

  it('prefers questions about facts the summary contains', () => {
    const questions = suggestedQuestions({
      duration: '24 months',
      awardCriteria: 'Quality 60, price 40',
      keyDates: [{ label: 'Clarification questions' }],
      eligibility: ['ISO 9001'],
    });
    expect(questions.some((q) => /how long/i.test(q))).toBe(true);
    expect(questions.some((q) => /scored/i.test(q))).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { INITIAL_CHAT_STATE, chatReducer, splitAnswer, type ChatAction, type ChatState } from './chat-state';

const run = (actions: ChatAction[]): ChatState => actions.reduce(chatReducer, INITIAL_CHAT_STATE);
const ask: ChatAction = { type: 'ask', key: 'k1', question: 'How long?' };

describe('chatReducer', () => {
  it('appends a user item and a streaming assistant item on ask', () => {
    const state = run([ask]);
    expect(state.items.map((item) => [item.role, item.status])).toEqual([['user', 'done'], ['assistant', 'streaming']]);
  });

  it('accumulates tokens, citations and the refusal flag', () => {
    const state = run([
      ask,
      { type: 'event', event: { event: 'meta', data: { threadId: 't1', messageId: 'm1' } } },
      { type: 'event', event: { event: 'token', data: { text: 'Two ' } } },
      { type: 'event', event: { event: 'token', data: { text: 'years [1].' } } },
      { type: 'event', event: { event: 'citation', data: { n: 1, chunkId: 'c1', quote: 'q', section: 's' } } },
      { type: 'event', event: { event: 'done', data: { refused: false, usage: { tokensIn: 1, tokensOut: 1 } } } },
    ]);
    const answer = state.items[1];
    expect(state.threadId).toBe('t1');
    expect(answer?.text).toBe('Two years [1].');
    expect(answer?.citations).toEqual([{ n: 1, passageId: 'c1', quote: 'q', section: 's' }]);
    expect(answer?.status).toBe('done');
    expect(answer?.refused).toBe(false);
  });

  it('marks a refusal', () => {
    const state = run([
      ask,
      { type: 'event', event: { event: 'done', data: { refused: true, usage: { tokensIn: 0, tokensOut: 0 } } } },
    ]);
    expect(state.items[1]?.refused).toBe(true);
  });

  it('records a failure from an error event and from a thrown request', () => {
    const fromEvent = run([ask, { type: 'event', event: { event: 'error', data: { code: 'LLM_UNAVAILABLE', message: 'x' } } }]);
    expect(fromEvent.items[1]?.failure?.kind).toBe('unavailable');
    const thrown = run([ask, { type: 'fail', failure: { kind: 'rate_limited', message: 'slow', retryAfterSeconds: 5 } }]);
    expect(thrown.items[1]?.status).toBe('failed');
    expect(thrown.items[1]?.failure?.retryAfterSeconds).toBe(5);
  });

  it('stops only a streaming answer', () => {
    expect(run([ask, { type: 'stop' }]).items[1]?.status).toBe('stopped');
    const done = run([
      ask,
      { type: 'event', event: { event: 'done', data: { refused: false, usage: { tokensIn: 0, tokensOut: 0 } } } },
      { type: 'stop' },
    ]);
    expect(done.items[1]?.status).toBe('done');
  });

  it('resets', () => {
    expect(run([ask, { type: 'reset' }])).toEqual(INITIAL_CHAT_STATE);
  });
});

describe('splitAnswer', () => {
  const citations = [
    { n: 1, passageId: 'c1', quote: 'q1', section: 's' },
    { n: 2, passageId: 'c2', quote: 'q2', section: 's' },
  ];

  it('replaces known markers with citation segments', () => {
    expect(splitAnswer('A [1]. B [2].', citations, true)).toEqual([
      { kind: 'text', text: 'A ' },
      { kind: 'cite', citation: citations[0] },
      { kind: 'text', text: '. B ' },
      { kind: 'cite', citation: citations[1] },
      { kind: 'text', text: '.' },
    ]);
  });

  it('expands grouped markers', () => {
    const kinds = splitAnswer('Both [1, 2].', citations, true).map((segment) => segment.kind);
    expect(kinds).toEqual(['text', 'cite', 'cite', 'text']);
  });

  it('drops unknown markers when final and keeps them while streaming', () => {
    expect(splitAnswer('X [9].', citations, true)).toEqual([{ kind: 'text', text: 'X ' }, { kind: 'text', text: '.' }]);
    expect(splitAnswer('X [9].', citations, false)).toEqual([{ kind: 'text', text: 'X [9].' }]);
  });
});

import { describe, expect, it } from 'vitest';
import { chatRequestSchema, chatSseEventSchema } from './chat';

describe('chatRequestSchema', () => {
  it('accepts a message with an optional thread id', () => {
    expect(chatRequestSchema.safeParse({ message: 'How long?' }).success).toBe(true);
    expect(
      chatRequestSchema.safeParse({ message: 'How long?', threadId: '0190f3c2-7a52-7d1e-8b0a-1c2d3e4f5a6b' }).success,
    ).toBe(true);
  });

  it('rejects empty, blank, oversized messages and bad thread ids', () => {
    expect(chatRequestSchema.safeParse({ message: '' }).success).toBe(false);
    expect(chatRequestSchema.safeParse({ message: '   ' }).success).toBe(false);
    expect(chatRequestSchema.safeParse({ message: 'x'.repeat(2001) }).success).toBe(false);
    expect(chatRequestSchema.safeParse({ message: 'hi', threadId: 'nope' }).success).toBe(false);
    expect(chatRequestSchema.safeParse({ message: 'hi', extra: 1 }).success).toBe(false);
  });
});

describe('chatSseEventSchema', () => {
  it('parses each event kind', () => {
    const events = [
      { event: 'meta', data: { threadId: 't', messageId: 'm' } },
      { event: 'token', data: { text: 'hi' } },
      { event: 'citation', data: { n: 1, chunkId: 'c', quote: 'q', section: 's' } },
      { event: 'done', data: { refused: false, usage: { tokensIn: 1, tokensOut: 2 } } },
      { event: 'error', data: { code: 'LLM_UNAVAILABLE', message: 'x' } },
    ];
    for (const event of events) expect(chatSseEventSchema.safeParse(event).success).toBe(true);
  });

  it('rejects an unknown event', () => {
    expect(chatSseEventSchema.safeParse({ event: 'other', data: {} }).success).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { createSseParser } from './sse';

describe('createSseParser', () => {
  it('parses complete events', () => {
    const parse = createSseParser();
    expect(parse('event: token\ndata: {"text":"a"}\n\nevent: done\ndata: {}\n\n')).toEqual([
      { event: 'token', data: '{"text":"a"}' },
      { event: 'done', data: '{}' },
    ]);
  });

  it('joins an event that arrives in pieces', () => {
    const parse = createSseParser();
    expect(parse('event: tok')).toEqual([]);
    expect(parse('en\ndata: {"te')).toEqual([]);
    expect(parse('xt":"a"}\n\n')).toEqual([{ event: 'token', data: '{"text":"a"}' }]);
  });

  it('ignores comments and heartbeats and reads CRLF', () => {
    const parse = createSseParser();
    expect(parse(': connected\n\n: ping\n\nevent: meta\r\ndata: {}\r\n\r\n')).toEqual([
      { event: 'meta', data: '{}' },
    ]);
  });

  it('joins multi line data', () => {
    const parse = createSseParser();
    expect(parse('data: a\ndata: b\n\n')).toEqual([{ event: 'message', data: 'a\nb' }]);
  });
});

import { describe, expect, it } from 'vitest';
import { formatSseEvent } from './sse';

describe('formatSseEvent', () => {
  it('writes the event name and one json data line', () => {
    expect(formatSseEvent({ event: 'token', data: { text: 'a\nb' } })).toBe(
      'event: token\ndata: {"text":"a\\nb"}\n\n',
    );
  });
});

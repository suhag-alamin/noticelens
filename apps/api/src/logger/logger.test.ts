import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { createLogger, resolveRequestId } from './logger';

function capture(): { stream: Writable; lines: () => Record<string, unknown>[] } {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, done) {
      chunks.push(String(chunk));
      done();
    },
  });
  return {
    stream,
    lines: () =>
      chunks
        .join('')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Record<string, unknown>),
  };
}

describe('createLogger', () => {
  it('redacts authorization and cookie headers', () => {
    const { stream, lines } = capture();
    const logger = createLogger({ level: 'info' }, stream);
    logger.info(
      {
        req: { headers: { authorization: 'Bearer secret', cookie: 'sid=secret', accept: 'x' } },
        res: { headers: { 'set-cookie': 'sid=secret' } },
      },
      'request',
    );
    const [line] = lines();
    const serialized = JSON.stringify(line);
    expect(serialized).not.toContain('secret');
    expect(serialized).toContain('"accept":"x"');
  });

  it('drops the query string from logged urls', () => {
    const { stream, lines } = capture();
    createLogger({ level: 'info' }, stream).info(
      { req: { method: 'GET', url: '/reset?token=abc123' } },
      'request',
    );
    expect(JSON.stringify(lines())).not.toContain('abc123');
  });

  it('respects the configured level', () => {
    const { stream, lines } = capture();
    const logger = createLogger({ level: 'warn' }, stream);
    logger.info('hidden');
    logger.warn('shown');
    expect(lines().map((l) => l['msg'])).toEqual(['shown']);
  });
});

describe('resolveRequestId', () => {
  it('reuses a well-formed incoming id', () => {
    expect(resolveRequestId('req-123_abc')).toBe('req-123_abc');
  });

  it('generates an id when the header is missing', () => {
    expect(resolveRequestId(undefined)).toMatch(/^[0-9a-f-]{36}$/);
  });

  it.each(['', 'has space', 'x'.repeat(129), 'bad\nline'])('replaces unsafe id %j', (value) => {
    expect(resolveRequestId(value)).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('uses the first value when the header repeats', () => {
    expect(resolveRequestId(['first', 'second'])).toBe('first');
  });
});

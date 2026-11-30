import { describe, expect, it } from 'vitest';
import { parseCookies } from './cookies';

describe('parseCookies', () => {
  it('parses several cookies', () => {
    expect(parseCookies('a=1; b=2;c=3')).toEqual({ a: '1', b: '2', c: '3' });
  });

  it('keeps equals signs inside values', () => {
    expect(parseCookies('token=abc=def==')).toEqual({ token: 'abc=def==' });
  });

  it('keeps the first value when a name repeats', () => {
    expect(parseCookies('a=first; a=second')).toEqual({ a: 'first' });
  });

  it('ignores malformed parts and an empty header', () => {
    expect(parseCookies('novalue; =x; ok=1')).toEqual({ ok: '1' });
    expect(parseCookies(undefined)).toEqual({});
    expect(parseCookies('')).toEqual({});
  });
});

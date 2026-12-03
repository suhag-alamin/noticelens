import { describe, expect, test, vi } from 'vitest';
import { ProviderError } from '../errors';
import { parseRetryAfterSeconds, parseRetryDelayFromMessage, mapHttpStatus } from './errors';
import { FakeProvider } from './fake';
import { GeminiProvider } from './gemini';
import type { GeminiTransport } from './gemini';
import { GroqProvider } from './groq';
import type { GroqTransport } from './groq';

const request = {
  task: 'tender.summarize',
  inputHash: 'h1',
  system: 'sys',
  user: 'user',
  maxOutputTokens: 100,
  timeoutMs: 1_000,
};

describe('error helpers', () => {
  test('parses Retry-After seconds into milliseconds', () => {
    expect(parseRetryAfterSeconds('2')).toBe(2_000);
    expect(parseRetryAfterSeconds('0.5')).toBe(500);
    expect(parseRetryAfterSeconds(null)).toBeUndefined();
    expect(parseRetryAfterSeconds('soon')).toBeUndefined();
  });

  test('reads retry delays from Gemini style messages', () => {
    expect(parseRetryDelayFromMessage('{"retryDelay":"12s"}')).toBe(12_000);
    expect(parseRetryDelayFromMessage('Please retry in 3.2s.')).toBe(3_200);
    expect(parseRetryDelayFromMessage('other')).toBeUndefined();
  });

  test.each([
    [429, 'rate_limit'],
    [500, 'server'],
    [503, 'server'],
    [408, 'timeout'],
    [401, 'auth'],
    [403, 'auth'],
    [400, 'invalid'],
    [404, 'invalid'],
  ] as const)('maps HTTP %i to %s', (status, kind) => {
    expect(mapHttpStatus('groq', status, 'm').kind).toBe(kind);
  });
});

describe('truncation flag', () => {
  test('is passed through from the transports', async () => {
    const gemini = new GeminiProvider({
      model: 'm',
      transport: { generate: vi.fn().mockResolvedValue({ text: '{', tokensIn: 1, tokensOut: 1, truncated: true }), stream: vi.fn() },
    });
    const groq = new GroqProvider({
      model: 'm',
      transport: { generate: vi.fn().mockResolvedValue({ text: '{', tokensIn: 1, tokensOut: 1, truncated: true }), stream: vi.fn() },
    });
    expect((await gemini.generate(request)).truncated).toBe(true);
    expect((await groq.generate(request)).truncated).toBe(true);
  });
});

describe('GeminiProvider', () => {
  test('passes the request to the transport with the configured model', async () => {
    const transport: GeminiTransport = {
      generate: vi.fn().mockResolvedValue({ text: '{}', tokensIn: 3, tokensOut: 2 }),
      stream: vi.fn(),
    };
    const provider = new GeminiProvider({ model: 'gem-model', transport });
    const result = await provider.generate({ ...request, jsonSchema: { type: 'object' } });
    expect(result).toEqual({ text: '{}', tokensIn: 3, tokensOut: 2 });
    expect(transport.generate).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'gem-model', jsonSchema: { type: 'object' }, maxOutputTokens: 100 }),
    );
  });

  test('maps unknown failures to server errors and keeps ProviderErrors as is', async () => {
    const original = new ProviderError('rate_limit', 'slow', { retryAfterMs: 10 });
    const transport: GeminiTransport = {
      generate: vi.fn().mockRejectedValueOnce(original).mockRejectedValueOnce(new Error('boom')),
      stream: vi.fn(),
    };
    const provider = new GeminiProvider({ model: 'm', transport });
    await expect(provider.generate(request)).rejects.toBe(original);
    await expect(provider.generate(request)).rejects.toMatchObject({ kind: 'server' });
  });

  test('maps aborts to timeouts', async () => {
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
    const transport: GeminiTransport = { generate: vi.fn().mockRejectedValue(abort), stream: vi.fn() };
    await expect(new GeminiProvider({ model: 'm', transport }).generate(request)).rejects.toMatchObject({
      kind: 'timeout',
    });
  });
});

describe('GroqProvider', () => {
  test('delegates generate and stream to the transport', async () => {
    const transport: GroqTransport = {
      generate: vi.fn().mockResolvedValue({ text: 'hi', tokensIn: 1, tokensOut: 1 }),
      async *stream() {
        yield 'a';
        yield 'b';
      },
    };
    const provider = new GroqProvider({ model: 'groq-model', transport });
    await expect(provider.generate(request)).resolves.toMatchObject({ text: 'hi' });
    const chunks: string[] = [];
    for await (const chunk of provider.stream(request)) {
      chunks.push(chunk);
    }
    expect(chunks).toEqual(['a', 'b']);
  });
});

describe('FakeProvider', () => {
  test('returns a fixture by task and counts calls', async () => {
    const provider = new FakeProvider({ fixtures: { 'tender.summarize': '{"ok":true}' } });
    await expect(provider.generate(request)).resolves.toMatchObject({ text: '{"ok":true}' });
    expect(provider.calls).toBe(1);
  });

  test('prefers a fixture keyed by task and input hash', async () => {
    const provider = new FakeProvider({
      fixtures: { 'tender.summarize': 'generic', 'tender.summarize:h1': 'specific' },
    });
    await expect(provider.generate(request)).resolves.toMatchObject({ text: 'specific' });
  });

  test('fails with invalid when no fixture exists', async () => {
    await expect(new FakeProvider().generate(request)).rejects.toMatchObject({ kind: 'invalid' });
  });

  test('can be configured to fail', async () => {
    const provider = new FakeProvider({ fixtures: { 'tender.summarize': 'x' } });
    provider.configure({ failWith: new ProviderError('server', 'down') });
    await expect(provider.generate(request)).rejects.toMatchObject({ kind: 'server' });
  });

  test('returns 429 with Retry-After until the configured time', async () => {
    const clock = { now: 0 };
    const provider = new FakeProvider({
      fixtures: { 'tender.summarize': 'x' },
      now: () => clock.now,
      behavior: { rateLimitedUntil: 1_000, retryAfterMs: 500 },
    });
    await expect(provider.generate(request)).rejects.toMatchObject({ kind: 'rate_limit', retryAfterMs: 500 });
    clock.now = 1_000;
    await expect(provider.generate(request)).resolves.toMatchObject({ text: 'x' });
  });

  test('delays responses through the injected sleep', async () => {
    const sleep = vi.fn().mockResolvedValue(undefined);
    const provider = new FakeProvider({ fixtures: { 'tender.summarize': 'x' }, behavior: { delayMs: 250 }, sleep });
    await provider.generate(request);
    expect(sleep).toHaveBeenCalledWith(250);
  });

  test('streams fixture text in chunks', async () => {
    const provider = new FakeProvider({ fixtures: { 'tender.summarize': 'one two three' } });
    const chunks: string[] = [];
    for await (const chunk of provider.stream(request)) {
      chunks.push(chunk);
    }
    expect(chunks.join('')).toBe('one two three');
    expect(chunks.length).toBeGreaterThan(1);
  });
});

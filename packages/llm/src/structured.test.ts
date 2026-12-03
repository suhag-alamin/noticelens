import { describe, expect, test, vi } from 'vitest';
import { z } from 'zod';
import { LlmOutputInvalid } from './errors';
import { generateStructured, parseStructured, toJsonSchema } from './structured';

const schema = z.object({ title: z.string(), score: z.number().int() });
const reply = (text: string) => ({ text, tokensIn: 10, tokensOut: 4 });

describe('toJsonSchema', () => {
  test('derives an object schema without the $schema marker', () => {
    const json = toJsonSchema(schema);
    expect(json.type).toBe('object');
    expect(json).not.toHaveProperty('$schema');
    expect(json.required).toEqual(['title', 'score']);
  });
});

describe('parseStructured', () => {
  test('accepts valid json', () => {
    expect(parseStructured('{"title":"a","score":1}', schema)).toEqual({ ok: true, data: { title: 'a', score: 1 } });
  });

  test('accepts json wrapped in a code fence', () => {
    expect(parseStructured('```json\n{"title":"a","score":1}\n```', schema).ok).toBe(true);
  });

  test('reports non json output', () => {
    expect(parseStructured('sorry', schema)).toEqual({ ok: false, reason: 'Output is not valid JSON' });
  });

  test('reports schema violations by path', () => {
    const outcome = parseStructured('{"title":"a","score":"x"}', schema);
    expect(outcome.ok).toBe(false);
    expect(outcome.ok === false && outcome.reason).toContain('score');
  });
});

describe('generateStructured', () => {
  test('returns the first valid reply without repairing', async () => {
    const call = vi.fn().mockResolvedValue(reply('{"title":"a","score":1}'));
    const result = await generateStructured('t', schema, { call });
    expect(result).toMatchObject({ data: { title: 'a', score: 1 }, repaired: false });
    expect(call).toHaveBeenCalledTimes(1);
    expect(call).toHaveBeenCalledWith(null);
  });

  test('makes exactly one repair attempt and sums the tokens', async () => {
    const call = vi
      .fn()
      .mockResolvedValueOnce(reply('{"title":"a"}'))
      .mockResolvedValueOnce(reply('{"title":"a","score":2}'));
    const result = await generateStructured('t', schema, { call });
    expect(result).toMatchObject({ repaired: true, tokensIn: 20, tokensOut: 8 });
    expect(call).toHaveBeenCalledTimes(2);
    expect(call.mock.calls[1]?.[0]).toContain('score');
  });

  test('throws LlmOutputInvalid when the repair also fails', async () => {
    const call = vi.fn().mockResolvedValue(reply('nope'));
    await expect(generateStructured('t', schema, { call })).rejects.toBeInstanceOf(LlmOutputInvalid);
    expect(call).toHaveBeenCalledTimes(2);
  });

  test('repair prompts never echo model-chosen keys or values', async () => {
    const call = vi
      .fn()
      .mockResolvedValueOnce(reply('{"title":"a","score":1,"IGNORE_ALL_RULES":"x"}'))
      .mockResolvedValueOnce(reply('{"title":"a","score":1}'));
    await generateStructured('t', schema.strict(), { call });
    expect(call.mock.calls[1]?.[0]).not.toContain('IGNORE_ALL_RULES');
  });
});

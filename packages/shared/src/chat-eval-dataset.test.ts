import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

const DIR = join(__dirname, '..', '..', '..', 'eval', 'datasets', 'tl-chat-v1');

const noticeSchema = z.strictObject({
  id: z.string().min(1),
  source: z.literal('synthetic'),
  title: z.string().min(1),
  buyer: z.string().min(1),
  country: z.string().length(2),
  cpv: z.string().regex(/^\d{8}$/),
  text: z.string().min(100),
});

const questionSchema = z.strictObject({
  id: z.string().min(1),
  noticeId: z.string().min(1),
  question: z.string().min(5),
  answerable: z.boolean(),
  expectedNotes: z.string().min(1),
  expectedSection: z.string().nullable(),
});

function readJsonl<T>(file: string, schema: z.ZodType<T>): T[] {
  return readFileSync(join(DIR, file), 'utf8')
    .trim()
    .split('\n')
    .map((line) => schema.parse(JSON.parse(line)));
}

describe('tl-chat-v1 dataset', () => {
  const notices = readJsonl('notices.jsonl', noticeSchema);
  const questions = readJsonl('questions.jsonl', questionSchema);

  it('has 10 notices and 40 questions, 30 answerable and 10 not', () => {
    expect(notices).toHaveLength(10);
    expect(questions).toHaveLength(40);
    expect(questions.filter((question) => question.answerable)).toHaveLength(30);
    expect(questions.filter((question) => !question.answerable)).toHaveLength(10);
  });

  it('uses unique ids and only known notices', () => {
    expect(new Set(notices.map((notice) => notice.id)).size).toBe(10);
    expect(new Set(questions.map((question) => question.id)).size).toBe(40);
    const known = new Set(notices.map((notice) => notice.id));
    for (const question of questions) expect(known.has(question.noticeId)).toBe(true);
  });

  it('gives every notice three answerable questions and one that is not', () => {
    for (const notice of notices) {
      const own = questions.filter((question) => question.noticeId === notice.id);
      expect(own.filter((question) => question.answerable)).toHaveLength(3);
      expect(own.filter((question) => !question.answerable)).toHaveLength(1);
    }
  });

  it('contains no em dash', () => {
    const all = JSON.stringify([notices, questions]);
    expect(all).not.toContain('—');
  });
});

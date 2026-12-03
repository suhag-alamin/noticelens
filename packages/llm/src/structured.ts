import { z } from 'zod';
import { LlmOutputInvalid } from './errors';

export function toJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const full = z.toJSONSchema(schema, { target: 'draft-7' }) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(full).filter(([key]) => key !== '$schema'));
}

export type ParseOutcome<T> = { ok: true; data: T } | { ok: false; reason: string };

export function parseStructured<T>(text: string, schema: z.ZodType<T>): ParseOutcome<T> {
  let json: unknown;
  try {
    json = JSON.parse(stripCodeFence(text));
  } catch {
    return { ok: false, reason: 'Output is not valid JSON' };
  }
  const result = schema.safeParse(json);
  if (result.success) {
    return { ok: true, data: result.data };
  }
  const reason = result.error.issues
    .slice(0, 5)
    .map((issue) => `${issue.path.map(String).join('.') || '(root)'}: ${issue.code}`)
    .join('; ');
  return { ok: false, reason };
}

export const TRUNCATED_REASON = 'The reply was cut off at the output token limit';

export function buildRepairPrompt(reason: string): string {
  return [
    'Your previous reply did not match the required JSON schema.',
    `Problems: ${reason}`,
    'Reply again with only valid JSON that matches the schema. Do not add commentary.',
    ...(reason === TRUNCATED_REASON ? ['Keep every field as short as possible so the reply fits.'] : []),
  ].join('\n');
}

export interface RepairDeps {
  call: (repairPrompt: string | null) => Promise<{ text: string; tokensIn: number; tokensOut: number; truncated?: boolean }>;
}

export interface StructuredResult<T> {
  data: T;
  text: string;
  tokensIn: number;
  tokensOut: number;
  repaired: boolean;
}

export async function generateStructured<T>(
  task: string,
  schema: z.ZodType<T>,
  deps: RepairDeps,
): Promise<StructuredResult<T>> {
  const first = await deps.call(null);
  const parsed: ParseOutcome<T> = first.truncated
    ? { ok: false, reason: TRUNCATED_REASON }
    : parseStructured(first.text, schema);
  if (parsed.ok) {
    return { data: parsed.data, text: first.text, tokensIn: first.tokensIn, tokensOut: first.tokensOut, repaired: false };
  }
  const second = await deps.call(buildRepairPrompt(parsed.reason));
  if (second.truncated) {
    throw new LlmOutputInvalid(task, `${TRUNCATED_REASON} after repair`, true);
  }
  const reparsed = parseStructured(second.text, schema);
  if (!reparsed.ok) {
    throw new LlmOutputInvalid(task, `Output failed validation after repair: ${reparsed.reason}`);
  }
  return {
    data: reparsed.data,
    text: second.text,
    tokensIn: first.tokensIn + second.tokensIn,
    tokensOut: first.tokensOut + second.tokensOut,
    repaired: true,
  };
}

const FENCE = /^```(?:json)?\s*([\s\S]*?)\s*```$/;

function stripCodeFence(text: string): string {
  const trimmed = text.trim();
  const match = FENCE.exec(trimmed);
  return match?.[1] ?? trimmed;
}

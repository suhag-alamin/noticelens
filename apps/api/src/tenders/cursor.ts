import { z } from 'zod';

const keysetSchema = z.object({
  k: z.union([z.string(), z.number(), z.null()]),
  id: z.uuid(),
});
const offsetSchema = z.object({ o: z.number().int().min(0) });

export type KeysetCursor = z.infer<typeof keysetSchema>;

export function encodeCursor(cursor: KeysetCursor | { o: number }): string {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

function decodeJson(raw: string): unknown {
  try {
    return JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

export function decodeCursor(raw: string): KeysetCursor | null {
  const parsed = keysetSchema.safeParse(decodeJson(raw));
  return parsed.success ? parsed.data : null;
}

export function decodeOffsetCursor(raw: string): number | null {
  const parsed = offsetSchema.safeParse(decodeJson(raw));
  return parsed.success ? parsed.data.o : null;
}

import { createHash } from 'node:crypto';

export interface CacheStore {
  get(key: string, workspaceId: string | null): Promise<unknown | null>;
  set(key: string, task: string, value: unknown, ttlSeconds: number | null, workspaceId: string | null): Promise<void>;
}

const WHITESPACE = /\s+/g;

export function normalizeInput(value: unknown): unknown {
  if (typeof value === 'string') {
    return value.normalize('NFC').replace(WHITESPACE, ' ').trim();
  }
  if (Array.isArray(value)) {
    return value.map(normalizeInput);
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, item]) => [key, normalizeInput(item)] as const);
    return Object.fromEntries(entries);
  }
  return value;
}

export interface CacheKeyParts {
  task: string;
  promptVersion: string;
  model: string;
  input: unknown;
  promptHash?: string;
  schemaHash?: string;
  workspaceId?: string | null;
}

export function buildCacheKey(parts: CacheKeyParts): string {
  const payload = JSON.stringify([
    parts.task,
    parts.promptVersion,
    parts.model,
    parts.promptHash ?? null,
    parts.schemaHash ?? null,
    parts.workspaceId ?? null,
    normalizeInput(parts.input),
  ]);
  return createHash('sha256').update(payload).digest('hex');
}

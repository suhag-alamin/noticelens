export const MOCK_NOW = new Date('2026-11-28T09:00:00Z');
const DAY_MS = 86_400_000;

export function pick<T>(items: readonly T[], index: number): T {
  const item = items[index % items.length];
  if (item === undefined) throw new Error('pick() called on an empty list');
  return item;
}

export function must<T>(value: T | undefined | null, what: string): T {
  if (value === undefined || value === null) throw new Error(`Missing mock data: ${what}`);
  return value;
}

export function addDays(base: Date, days: number): string {
  return new Date(base.getTime() + days * DAY_MS).toISOString();
}

export function daysUntil(iso: string): number {
  return Math.ceil((new Date(iso).getTime() - MOCK_NOW.getTime()) / DAY_MS);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

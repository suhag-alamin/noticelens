export const POSITION_STEP = 1;
export const MIN_POSITION_GAP = 1e-6;

const MENTION_PATTERN = /(^|\s)@([a-z0-9._-]+)/gi;
const TRAILING_PUNCTUATION = /[._-]+$/;

export interface MentionCandidate {
  id: string;
  handle: string;
}

export function positionBetween(before: number | null, after: number | null): number {
  if (before === null && after === null) return 0;
  if (before === null) return (after ?? 0) - POSITION_STEP;
  if (after === null) return before + POSITION_STEP;
  return (before + after) / 2;
}

export function needsRebalance(before: number | null, after: number | null): boolean {
  if (before === null || after === null) return false;
  return Math.abs(after - before) < MIN_POSITION_GAP;
}

export function handleOf(email: string): string {
  return (email.split('@')[0] ?? '').toLowerCase();
}

export function parseMentions(
  body: string,
  members: readonly MentionCandidate[],
  authorId: string,
): string[] {
  const byHandle = new Map<string, string>();
  for (const member of members) {
    if (!byHandle.has(member.handle)) byHandle.set(member.handle, member.id);
  }
  const found: string[] = [];
  for (const match of body.matchAll(MENTION_PATTERN)) {
    const raw = (match[2] ?? '').toLowerCase();
    const id = byHandle.get(raw) ?? byHandle.get(raw.replace(TRAILING_PUNCTUATION, ''));
    if (id && id !== authorId && !found.includes(id)) found.push(id);
  }
  return found;
}

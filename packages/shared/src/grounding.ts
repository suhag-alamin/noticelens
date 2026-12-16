export function normalizeForGrounding(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function isGrounded(quote: string, source: string): boolean {
  const needle = normalizeForGrounding(quote);
  if (needle.length === 0) return false;
  return normalizeForGrounding(source).includes(needle);
}

export interface GroundingResult<T> {
  kept: T[];
  dropped: number;
}

export function dropUngrounded<T extends { quote: string }>(
  items: readonly T[],
  source: string,
): GroundingResult<T> {
  const normalizedSource = normalizeForGrounding(source);
  const kept = items.filter((item) => {
    const needle = normalizeForGrounding(item.quote);
    return needle.length > 0 && normalizedSource.includes(needle);
  });
  return { kept, dropped: items.length - kept.length };
}

export interface PassageSource {
  id: string;
  content: string;
}

export function locatePassage(quote: string, passages: readonly PassageSource[]): string | null {
  const needle = normalizeForGrounding(quote);
  if (needle.length === 0) return null;
  const hit = passages.find((passage) => normalizeForGrounding(passage.content).includes(needle));
  return hit?.id ?? null;
}

const MAX_INITIALS = 2;

export function initialsOf(name: string | null, email: string): string {
  const source = (name ?? '').trim() || email;
  const words = source.split(/[\s@._-]+/).filter(Boolean);
  const letters = words.slice(0, MAX_INITIALS).map((word) => word.charAt(0).toUpperCase());
  return letters.join('') || '?';
}

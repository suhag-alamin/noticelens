const DATE_SHAPE = /^\d{1,4}[./-]\d{1,2}[./-]\d{1,4}$/;
const NUMBER_PATTERN =
  /\d{1,4}[./-]\d{1,2}[./-]\d{1,4}|\d{1,3}(?:[ \xa0.,']\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?/g;

export interface NumbersCheckResult {
  ok: boolean;
  missing: string[];
}

function canonical(token: string): string {
  const digits = token.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  return digits;
}

export function extractNumbers(text: string): Set<string> {
  const found = new Set<string>();
  for (const match of text.matchAll(NUMBER_PATTERN)) {
    const token = match[0];
    const parts = DATE_SHAPE.test(token) ? token.split(/[./-]/) : [token];
    for (const part of parts) found.add(canonical(part));
  }
  return found;
}

export function checkNumbers(source: string, translation: string): NumbersCheckResult {
  const translated = extractNumbers(translation);
  const missing = [...extractNumbers(source)].filter((number) => !translated.has(number));
  return { ok: missing.length === 0, missing };
}

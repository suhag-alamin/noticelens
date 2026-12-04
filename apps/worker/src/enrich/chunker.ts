const CHARS_PER_TOKEN = 4;
const TARGET_TOKENS = 500;
const MIN_TOKENS = 400;
const MAX_TOKENS = 600;
const OVERLAP_TOKENS = 80;
const SECTION_SEPARATOR = '\n\n';

export const CHUNK_TARGET_CHARS = TARGET_TOKENS * CHARS_PER_TOKEN;
export const CHUNK_MIN_CHARS = MIN_TOKENS * CHARS_PER_TOKEN;
export const CHUNK_MAX_CHARS = MAX_TOKENS * CHARS_PER_TOKEN;
export const CHUNK_OVERLAP_CHARS = OVERLAP_TOKENS * CHARS_PER_TOKEN;

export interface SectionInput {
  section: string;
  text: string;
}

export interface SectionSpan {
  section: string;
  start: number;
  end: number;
}

export interface NoticeDocument {
  text: string;
  sections: SectionSpan[];
}

export interface TextChunk {
  ord: number;
  section: string;
  content: string;
  charStart: number;
  charEnd: number;
}

export function buildDocument(inputs: readonly SectionInput[]): NoticeDocument {
  let text = '';
  const sections: SectionSpan[] = [];
  for (const input of inputs) {
    const body = input.text.trim();
    if (body.length === 0) continue;
    if (text.length > 0) text += SECTION_SEPARATOR;
    const start = text.length;
    text += body;
    sections.push({ section: input.section, start, end: text.length });
  }
  return { text, sections };
}

const isSpace = (char: string | undefined): boolean => char !== undefined && /\s/.test(char);

function skipSpaces(text: string, from: number, limit: number): number {
  let index = from;
  while (index < limit && isSpace(text[index])) index += 1;
  return index;
}

function windowEnd(text: string, start: number, limit: number): number {
  const hardEnd = Math.min(limit, start + CHUNK_MAX_CHARS);
  if (hardEnd === limit) return limit;
  for (let index = hardEnd; index > start + CHUNK_MIN_CHARS; index -= 1) {
    if (isSpace(text[index])) return index;
  }
  return hardEnd;
}

function trimEnd(text: string, start: number, end: number): number {
  let index = end;
  while (index > start && isSpace(text[index - 1])) index -= 1;
  return index;
}

function chunkSpan(text: string, span: SectionSpan): Array<[number, number]> {
  const windows: Array<[number, number]> = [];
  let start = skipSpaces(text, span.start, span.end);
  while (start < span.end) {
    const end = windowEnd(text, start, span.end);
    windows.push([start, trimEnd(text, start, end)]);
    if (end >= span.end) break;
    start = skipSpaces(text, Math.max(end - CHUNK_OVERLAP_CHARS, start + 1), span.end);
  }
  return windows;
}

export function chunkSections(doc: NoticeDocument): TextChunk[] {
  const chunks: TextChunk[] = [];
  for (const span of doc.sections) {
    for (const [charStart, charEnd] of chunkSpan(doc.text, span)) {
      chunks.push({
        ord: chunks.length,
        section: span.section,
        content: doc.text.slice(charStart, charEnd),
        charStart,
        charEnd,
      });
    }
  }
  return chunks;
}

import { describe, expect, it } from 'vitest';
import { CHUNK_MAX_CHARS, CHUNK_OVERLAP_CHARS, buildDocument, chunkSections } from './chunker';

const words = (count: number): string =>
  Array.from({ length: count }, (_, index) => `word${index}`).join(' ');

describe('buildDocument', () => {
  it('skips empty sections and joins the rest', () => {
    const doc = buildDocument([
      { section: 'description', text: 'Alpha' },
      { section: 'lots', text: '   ' },
      { section: 'conditions', text: 'Beta' },
    ]);
    expect(doc.text).toBe('Alpha\n\nBeta');
    expect(doc.sections).toEqual([
      { section: 'description', start: 0, end: 5 },
      { section: 'conditions', start: 7, end: 11 },
    ]);
  });
});

describe('chunkSections', () => {
  it('maps every chunk back to the exact source text', () => {
    const doc = buildDocument([
      { section: 'description', text: words(900) },
      { section: 'lots', text: words(50) },
      { section: 'conditions', text: words(700) },
    ]);
    const chunks = chunkSections(doc);
    expect(chunks.length).toBeGreaterThan(3);
    for (const chunk of chunks) {
      expect(doc.text.slice(chunk.charStart, chunk.charEnd)).toBe(chunk.content);
      expect(chunk.content.length).toBeLessThanOrEqual(CHUNK_MAX_CHARS);
      expect(chunk.content.trim()).toBe(chunk.content);
    }
    expect(chunks.map((chunk) => chunk.ord)).toEqual(chunks.map((_, index) => index));
  });

  it('never crosses a section boundary', () => {
    const doc = buildDocument([
      { section: 'description', text: words(600) },
      { section: 'lots', text: words(600) },
    ]);
    for (const chunk of chunkSections(doc)) {
      const owner = doc.sections.find(
        (entry) => chunk.charStart >= entry.start && chunk.charStart < entry.end,
      );
      expect(owner?.section).toBe(chunk.section);
      expect(chunk.charEnd).toBeLessThanOrEqual(owner?.end ?? 0);
    }
  });

  it('overlaps consecutive chunks of one section', () => {
    const doc = buildDocument([{ section: 'description', text: words(1500) }]);
    const chunks = chunkSections(doc);
    for (let index = 1; index < chunks.length; index += 1) {
      const previous = chunks[index - 1];
      const current = chunks[index];
      if (!previous || !current) throw new Error('missing chunk');
      const overlap = previous.charEnd - current.charStart;
      expect(overlap).toBeGreaterThan(0);
      expect(overlap).toBeLessThanOrEqual(CHUNK_OVERLAP_CHARS);
    }
  });

  it('keeps a short section as a single chunk', () => {
    const chunks = chunkSections(buildDocument([{ section: 'description', text: 'Short text.' }]));
    expect(chunks).toHaveLength(1);
    expect(chunks[0]?.content).toBe('Short text.');
  });

  it('returns no chunks for an empty document', () => {
    expect(chunkSections(buildDocument([]))).toEqual([]);
  });
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ExtractionError, extractText } from './extract-text';

const FIXTURES = join(import.meta.dirname, '../../test/fixtures/profile');
const PDF = 'application/pdf';
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function fixture(name: string): Buffer {
  return readFileSync(join(FIXTURES, name));
}

describe('FR-PRF-01 extractText', () => {
  it('reads text from a PDF', async () => {
    const text = await extractText(fixture('capability.pdf'), PDF);
    expect(text).toContain('Northwind Digital GmbH');
    expect(text).toContain('ISO 27001');
  });

  it('reads text from a DOCX', async () => {
    const text = await extractText(fixture('capability.docx'), DOCX);
    expect(text).toContain('Northwind Digital GmbH');
    expect(text).toContain('Kubernetes');
  });

  it('rejects a PDF over the page limit', async () => {
    await expect(extractText(fixture('fifty-one-pages.pdf'), PDF)).rejects.toMatchObject({
      name: 'ExtractionError',
      code: 'TOO_MANY_PAGES',
    });
  });

  it('accepts a PDF exactly at a custom page limit', async () => {
    const text = await extractText(fixture('fifty-one-pages.pdf'), PDF, { maxPages: 51 });
    expect(text).toContain('Page 51');
  });

  it('rejects bytes that are not a readable document', async () => {
    await expect(extractText(Buffer.from('%PDF-1.4 garbage'), PDF)).rejects.toBeInstanceOf(
      ExtractionError,
    );
    await expect(extractText(Buffer.from('PK\u0003\u0004 nope'), DOCX)).rejects.toBeInstanceOf(
      ExtractionError,
    );
  });

  it('fails when the time budget is exhausted', async () => {
    await expect(
      extractText(fixture('fifty-one-pages.pdf'), PDF, { maxPages: 51, timeoutMs: 1 }),
    ).rejects.toMatchObject({ code: 'TIMEOUT' });
  });

  it('caps the extracted text length', async () => {
    const text = await extractText(fixture('capability.pdf'), PDF, { maxChars: 40 });
    expect(text.length).toBeLessThanOrEqual(40);
  });
});

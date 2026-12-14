import { PROFILE_TEXT_MAX_CHARS, UPLOAD_MAX_PAGES } from '@noticelens/shared';
import mammoth from 'mammoth';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

export const EXTRACT_TIMEOUT_MS = 30_000;
const PDF_MIME = 'application/pdf';

export type ExtractionErrorCode =
  | 'TOO_MANY_PAGES'
  | 'TIMEOUT'
  | 'EMPTY'
  | 'UNREADABLE'
  | 'FILE_NOT_FOUND';

export class ExtractionError extends Error {
  constructor(
    readonly code: ExtractionErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ExtractionError';
  }
}

export interface ExtractOptions {
  timeoutMs?: number;
  maxPages?: number;
  maxChars?: number;
}

async function readPdf(bytes: Buffer, maxPages: number, deadline: number): Promise<string> {
  const task = getDocument({
    data: new Uint8Array(bytes),
    useSystemFonts: false,
    disableFontFace: true,
    enableXfa: false,
    verbosity: 0,
  });
  try {
    const doc = await task.promise;
    if (doc.numPages > maxPages) {
      throw new ExtractionError('TOO_MANY_PAGES', `The document has more than ${maxPages} pages.`);
    }
    const pages: string[] = [];
    for (let number = 1; number <= doc.numPages; number += 1) {
      if (Date.now() > deadline) throw new ExtractionError('TIMEOUT', 'Reading took too long.');
      const content = await (await doc.getPage(number)).getTextContent();
      pages.push(
        content.items.map((item) => ('str' in item ? item.str : '')).join(' '),
      );
    }
    return pages.join('\n');
  } finally {
    await task.destroy();
  }
}

async function readDocx(bytes: Buffer): Promise<string> {
  const result = await mammoth.extractRawText({ buffer: bytes });
  return result.value;
}

function normalize(text: string, maxChars: number): string {
  return text
    .replace(/[^\S\n]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, maxChars);
}

export async function extractText(
  bytes: Buffer,
  mime: string,
  options: ExtractOptions = {},
): Promise<string> {
  const timeoutMs = options.timeoutMs ?? EXTRACT_TIMEOUT_MS;
  const maxPages = options.maxPages ?? UPLOAD_MAX_PAGES;
  const maxChars = options.maxChars ?? PROFILE_TEXT_MAX_CHARS;
  const deadline = Date.now() + timeoutMs;

  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new ExtractionError('TIMEOUT', 'Reading took too long.')),
      timeoutMs,
    );
  });
  try {
    const raw = await Promise.race([
      mime === PDF_MIME ? readPdf(bytes, maxPages, deadline) : readDocx(bytes),
      timeout,
    ]);
    const text = normalize(raw, maxChars);
    if (text.length === 0) {
      throw new ExtractionError('EMPTY', 'No readable text was found in the document.');
    }
    return text;
  } catch (error) {
    if (error instanceof ExtractionError) throw error;
    throw new ExtractionError('UNREADABLE', 'The document could not be read.');
  } finally {
    clearTimeout(timer);
  }
}

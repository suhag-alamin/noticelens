import type { UPLOAD_MIME_TYPES } from '@noticelens/shared';

export interface SniffedUpload {
  mime: (typeof UPLOAD_MIME_TYPES)[number];
  extension: 'pdf' | 'docx';
}

const PDF_MAGIC = Buffer.from('%PDF-');
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const DOCX_MARKER = Buffer.from('word/');

export function sniffUpload(bytes: Buffer): SniffedUpload | null {
  if (bytes.subarray(0, PDF_MAGIC.length).equals(PDF_MAGIC)) {
    return { mime: 'application/pdf', extension: 'pdf' };
  }
  if (bytes.subarray(0, ZIP_MAGIC.length).equals(ZIP_MAGIC) && bytes.includes(DOCX_MARKER)) {
    return {
      mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      extension: 'docx',
    };
  }
  return null;
}

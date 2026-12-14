import { describe, expect, it } from 'vitest';
import { sniffUpload } from './file-sniffer';

const PDF = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF');
const DOCX = Buffer.concat([
  Buffer.from([0x50, 0x4b, 0x03, 0x04]),
  Buffer.from('[Content_Types].xml word/document.xml'),
]);

describe('FR-PRF-01 sniffUpload', () => {
  it('detects a PDF by magic bytes', () => {
    expect(sniffUpload(PDF)).toEqual({
      mime: 'application/pdf',
      extension: 'pdf',
    });
  });

  it('detects a DOCX by zip magic and word entries', () => {
    expect(sniffUpload(DOCX)?.extension).toBe('docx');
  });

  it('rejects a zip that is not a docx', () => {
    const zip = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('a.txt')]);
    expect(sniffUpload(zip)).toBeNull();
  });

  it('rejects content whose extension would lie', () => {
    expect(sniffUpload(Buffer.from('MZ\x90\x00 not a pdf'))).toBeNull();
    expect(sniffUpload(Buffer.from('<html>%PDF-</html>'))).toBeNull();
  });

  it('rejects empty input', () => {
    expect(sniffUpload(Buffer.alloc(0))).toBeNull();
  });
});

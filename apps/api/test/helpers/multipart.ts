import { randomUUID } from 'node:crypto';

export interface MultipartPayload {
  body: Buffer;
  headers: Record<string, string>;
}

export function multipartFile(
  filename: string,
  content: Buffer,
  contentType = 'application/octet-stream',
): MultipartPayload {
  const boundary = `----noticelens${randomUUID()}`;
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`,
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  return {
    body: Buffer.concat([head, content, tail]),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  };
}

export const SAMPLE_PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n',
);

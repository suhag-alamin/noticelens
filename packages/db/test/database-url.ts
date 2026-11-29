import { randomBytes } from 'node:crypto';

export function newTemplateName(): string {
  return `tenderlens_template_${randomBytes(4).toString('hex')}`;
}

export function withDatabase(connectionUrl: string, database: string): string {
  const url = new URL(connectionUrl);
  url.pathname = `/${database}`;
  return url.toString();
}

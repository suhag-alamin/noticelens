import { randomBytes } from 'node:crypto';

export function newTemplateName(): string {
  return `tenderlens_template_${randomBytes(4).toString('hex')}`;
}

export function withDatabase(connectionUrl: string, database: string): string {
  const url = new URL(connectionUrl);
  url.pathname = `/${database}`;
  return url.toString();
}

export type AppRole = 'app_migrator' | 'app_user' | 'app_worker';

export const TEST_ROLE_PASSWORD = 'test_role_password';

export function withRole(connectionUrl: string, role: AppRole): string {
  const url = new URL(connectionUrl);
  url.username = role;
  url.password = TEST_ROLE_PASSWORD;
  return url.toString();
}

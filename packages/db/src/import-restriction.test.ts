import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));

async function lint(code: string, filePath: string): Promise<string[]> {
  const eslint = new ESLint({ cwd: ROOT });
  const [result] = await eslint.lintText(code, { filePath: `${ROOT}${filePath}` });
  return (result?.messages ?? []).map((message) => message.ruleId ?? 'parse');
}

describe('raw prisma client import restriction', () => {
  it('rejects the prisma client in app code', async () => {
    const rules = await lint("import { PrismaClient } from '@prisma/client';\nexport const c = PrismaClient;\n", 'apps/api/src/x.ts');

    expect(rules).toContain('no-restricted-imports');
  });

  it('rejects reaching into the generated client', async () => {
    const rules = await lint("import { Prisma } from '@tenderlens/db/src/generated/client';\nexport const p = Prisma;\n", 'apps/worker/src/x.ts');

    expect(rules).toContain('no-restricted-imports');
  });

  it('allows the public package entry point', async () => {
    const rules = await lint("import { createTenantClient } from '@tenderlens/db';\nexport const c = createTenantClient;\n", 'apps/api/src/x.ts');

    expect(rules).not.toContain('no-restricted-imports');
  });

  it('allows the db package itself', async () => {
    const rules = await lint("import { PrismaClient } from './generated/client';\nexport const c = PrismaClient;\n", 'packages/db/src/x.ts');

    expect(rules).not.toContain('no-restricted-imports');
  });
});

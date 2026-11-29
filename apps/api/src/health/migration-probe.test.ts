import { describe, expect, it } from 'vitest';
import { PrismaMigrationProbe } from './migration-probe';

function probe(rows: Record<string, unknown>[][]) {
  const queue = [...rows];
  return new PrismaMigrationProbe({ query: async () => ({ rows: queue.shift() ?? [] }) } as never);
}

describe('PrismaMigrationProbe', () => {
  it('passes when the migrations table does not exist yet', async () => {
    await expect(probe([[{ table: null }]]).assertCurrent()).resolves.toBeUndefined();
  });

  it('passes when no migration is unfinished', async () => {
    await expect(
      probe([[{ table: '_prisma_migrations' }], [{ pending: '0' }]]).assertCurrent(),
    ).resolves.toBeUndefined();
  });

  it('fails when a migration is unfinished', async () => {
    await expect(
      probe([[{ table: '_prisma_migrations' }], [{ pending: '2' }]]).assertCurrent(),
    ).rejects.toThrow(/pending/);
  });
});

import { z } from 'zod';
import { Prisma } from './generated/client';
import { createPrismaClient } from './client';
import type { PrismaClient } from './generated/client';

const tenantContextSchema = z.object({
  workspaceId: z.uuid(),
  userId: z.string().min(1),
});

export type TenantContext = z.infer<typeof tenantContextSchema>;
export type TenantTx = Prisma.TransactionClient;

export interface TenantClient {
  withWorkspace<T>(ctx: TenantContext, fn: (tx: TenantTx) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export async function runInWorkspace<T>(
  prisma: PrismaClient,
  ctx: TenantContext,
  fn: (tx: TenantTx) => Promise<T>,
): Promise<T> {
  const { workspaceId, userId } = tenantContextSchema.parse(ctx);
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw(
      Prisma.sql`select set_config('app.workspace_id', ${workspaceId}, true), set_config('app.user_id', ${userId}, true)`,
    );
    return fn(tx);
  });
}

export function createTenantClient(connectionString: string): TenantClient {
  const prisma = createPrismaClient(connectionString);
  return {
    withWorkspace: (ctx, fn) => runInWorkspace(prisma, ctx, fn),
    close: () => prisma.$disconnect(),
  };
}

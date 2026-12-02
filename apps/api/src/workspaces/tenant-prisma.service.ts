import { Inject, Injectable } from '@nestjs/common';
import type { TenantClient, TenantTx } from '@tenderlens/db';
import { requireWorkspaceContext } from '../common/workspace-context';
import { TENANT_CLIENT } from '../tokens';

@Injectable()
export class TenantPrismaService {
  constructor(@Inject(TENANT_CLIENT) private readonly tenant: TenantClient) {}

  run<T>(fn: (tx: TenantTx) => Promise<T>): Promise<T> {
    const { workspaceId, userId } = requireWorkspaceContext();
    return this.tenant.withWorkspace({ workspaceId, userId }, fn);
  }
}

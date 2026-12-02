import { Controller, Get, Inject, Query, UseGuards } from '@nestjs/common';
import { type AuditQuery, auditQuerySchema } from '@noticelens/shared';
import { AuthGuard } from '../auth/auth.guard';
import type { CurrentUserData } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { PlatformAdminGuard } from '../auth/platform-admin.guard';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AuditQueryService } from './audit-query.service';

@Controller('admin/audit')
@UseGuards(AuthGuard, PlatformAdminGuard)
export class AdminAuditController {
  constructor(@Inject(AuditQueryService) private readonly auditQuery: AuditQueryService) {}

  @Get()
  list(
    @CurrentUser() user: CurrentUserData,
    @Query(new ZodValidationPipe(auditQuerySchema)) query: AuditQuery,
  ) {
    return this.auditQuery.list(user.id, query);
  }
}

import { Body, Controller, Get, HttpCode, Inject, Post } from '@nestjs/common';
import {
  type BillingSummaryDto,
  type CheckoutInput,
  type RedirectDto,
  checkoutSchema,
} from '@tenderlens/shared';
import type { CurrentUserData } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Roles } from '../workspaces/roles';
import { WorkspaceScope } from '../workspaces/workspace-scope';
import { BillingService } from './billing.service';

@Controller()
export class BillingController {
  constructor(@Inject(BillingService) private readonly billing: BillingService) {}

  @Get('w/:workspaceId/billing')
  @WorkspaceScope()
  summary(): Promise<BillingSummaryDto> {
    return this.billing.getSummary();
  }

  @Post('w/:workspaceId/billing/checkout')
  @HttpCode(200)
  @WorkspaceScope()
  @Roles('owner')
  checkout(
    @CurrentUser() user: CurrentUserData,
    @Body(new ZodValidationPipe(checkoutSchema)) body: CheckoutInput,
  ): Promise<RedirectDto> {
    return this.billing.startCheckout(user, body.planCode);
  }

  @Post('w/:workspaceId/billing/portal')
  @HttpCode(200)
  @WorkspaceScope()
  @Roles('owner')
  portal(): Promise<RedirectDto> {
    return this.billing.openPortal();
  }
}

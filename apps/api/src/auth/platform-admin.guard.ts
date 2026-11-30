import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { ApiError } from '../errors/api-error';
import type { AuthenticatedRequest } from './auth.types';

@Injectable()
export class PlatformAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const auth = context.switchToHttp().getRequest<AuthenticatedRequest>().auth;
    if (!auth) throw new ApiError('UNAUTHENTICATED', 'Sign in to continue.');
    if (!auth.user.isPlatformAdmin)
      throw new ApiError('FORBIDDEN', 'You do not have access to this resource.');
    if (!auth.user.twoFactorEnabled || !auth.twoFactorVerifiedAt) {
      throw new ApiError('TWO_FACTOR_REQUIRED', 'Verify a two-factor code to access admin pages.');
    }
    return true;
  }
}

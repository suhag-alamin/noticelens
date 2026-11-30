import { type ExecutionContext, createParamDecorator } from '@nestjs/common';
import { ApiError } from '../errors/api-error';
import type { AuthenticatedRequest, CurrentUserData } from './auth.types';

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): CurrentUserData => {
    const auth = context.switchToHttp().getRequest<AuthenticatedRequest>().auth;
    if (!auth) throw new ApiError('UNAUTHENTICATED', 'Sign in to continue.');
    return auth.user;
  },
);

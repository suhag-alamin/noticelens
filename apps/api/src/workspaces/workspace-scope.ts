import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  UseGuards,
  UseInterceptors,
  applyDecorators,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { AuthGuard } from '../auth/auth.guard';
import { runWithWorkspace } from '../common/workspace-context';
import { ApiError } from '../errors/api-error';
import { WorkspaceGuard, type WorkspaceRequest } from './workspace.guard';

@Injectable()
export class WorkspaceContextInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const workspaceContext = context.switchToHttp().getRequest<WorkspaceRequest>().workspaceContext;
    if (!workspaceContext) throw new ApiError('INTERNAL', 'Workspace context is not available.');
    return new Observable((subscriber) =>
      runWithWorkspace(workspaceContext, () => next.handle().subscribe(subscriber)),
    );
  }
}

export const WorkspaceScope = () =>
  applyDecorators(
    UseGuards(AuthGuard, WorkspaceGuard),
    UseInterceptors(WorkspaceContextInterceptor),
  );

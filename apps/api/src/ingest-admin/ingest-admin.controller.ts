import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  backfillRequestSchema,
  ingestFailuresQuerySchema,
  ingestRunsQuerySchema,
  type BackfillRequest,
} from '@noticelens/shared';
import { z } from 'zod';
import { AuthGuard } from '../auth/auth.guard';
import { PlatformAdminGuard } from '../auth/platform-admin.guard';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { IngestAdminService } from './ingest-admin.service';

const ACCEPTED = 202;

@Controller('admin/ingest')
@UseGuards(AuthGuard, PlatformAdminGuard)
export class IngestAdminController {
  constructor(@Inject(IngestAdminService) private readonly service: IngestAdminService) {}

  @Get('runs')
  runs(
    @Query(new ZodValidationPipe(ingestRunsQuerySchema))
    query: z.infer<typeof ingestRunsQuerySchema>,
  ) {
    return this.service.listRuns(query);
  }

  @Get('failures')
  failures(
    @Query(new ZodValidationPipe(ingestFailuresQuerySchema))
    query: z.infer<typeof ingestFailuresQuerySchema>,
  ) {
    return this.service.listFailures(query);
  }

  @Get('health')
  health() {
    return this.service.health();
  }

  @Get('pipeline')
  pipeline() {
    return this.service.pipelineCounts();
  }

  @Post('failures/:id/retry')
  @HttpCode(ACCEPTED)
  async retry(
    @Param('id', new ZodValidationPipe(z.uuid())) id: string,
  ): Promise<{ accepted: true }> {
    await this.service.retryFailure(id);
    return { accepted: true };
  }

  @Post('backfill')
  @HttpCode(ACCEPTED)
  backfill(@Body(new ZodValidationPipe(backfillRequestSchema)) body: BackfillRequest) {
    return this.service.backfill(body);
  }
}

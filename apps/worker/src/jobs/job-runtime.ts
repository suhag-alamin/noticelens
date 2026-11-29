import { Inject, Injectable } from '@nestjs/common';
import type { Logger } from 'pino';
import { MetricsService } from '../metrics/metrics.service';
import { LOGGER } from '../tokens';

@Injectable()
export class JobRuntime {
  constructor(
    @Inject(LOGGER) readonly logger: Logger,
    @Inject(MetricsService) readonly metrics: MetricsService,
  ) {}
}

import { Global, Module } from '@nestjs/common';
import { MetricsLifecycle } from './metrics.lifecycle';
import { MetricsService } from './metrics.service';

@Global()
@Module({
  providers: [MetricsService, MetricsLifecycle],
  exports: [MetricsService, MetricsLifecycle],
})
export class MetricsModule {}

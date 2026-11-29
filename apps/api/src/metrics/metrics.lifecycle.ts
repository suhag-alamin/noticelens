import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import type { AddressInfo } from 'node:net';
import type { Env } from '../config/env';
import { ENV } from '../tokens';
import { MetricsService } from './metrics.service';
import { type MetricsServer, startMetricsServer } from './metrics-server';

@Injectable()
export class MetricsLifecycle implements OnApplicationBootstrap, OnApplicationShutdown {
  private server: MetricsServer | undefined;

  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(MetricsService) private readonly metrics: MetricsService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    this.server = await startMetricsServer(
      this.metrics.registry,
      this.env.METRICS_HOST,
      this.env.METRICS_PORT,
    );
  }

  get port(): number | undefined {
    const address = this.server?.address();
    return typeof address === 'object' && address !== null
      ? (address as AddressInfo).port
      : undefined;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.server?.close();
  }
}

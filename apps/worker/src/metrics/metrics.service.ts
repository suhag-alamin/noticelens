import { Injectable } from '@nestjs/common';
import { Counter, Gauge, Histogram, Registry, collectDefaultMetrics } from '@prometheus-io/client';

export type QueueDepth = Record<string, Record<string, number>>;

export interface JobObservation {
  queue: string;
  name: string;
}

const JOB_BUCKETS_SECONDS = [0.05, 0.1, 0.5, 1, 2.5, 5, 15, 30, 60, 120, 300, 600];

@Injectable()
export class MetricsService {
  readonly registry = new Registry();

  private depthSource: (() => Promise<QueueDepth>) | undefined;

  private readonly jobDuration = new Histogram({
    name: 'job_duration_seconds',
    help: 'Job handler duration in seconds',
    labelNames: ['queue', 'name'],
    buckets: JOB_BUCKETS_SECONDS,
    registers: [this.registry],
  });

  private readonly jobFailures = new Counter({
    name: 'job_failures_total',
    help: 'Number of failed job attempts',
    labelNames: ['queue', 'name'],
    registers: [this.registry],
  });

  constructor() {
    collectDefaultMetrics({ register: this.registry });
    const source = (): Promise<QueueDepth> => this.depthSource?.() ?? Promise.resolve({});
    new Gauge({
      name: 'queue_depth',
      help: 'Jobs per queue and state',
      labelNames: ['queue', 'state'],
      registers: [this.registry],
      async collect() {
        const depth = await source().catch(() => undefined);
        if (!depth) return;
        this.reset();
        for (const [queue, states] of Object.entries(depth)) {
          for (const [state, count] of Object.entries(states)) {
            this.set({ queue, state }, count);
          }
        }
      },
    });
  }

  setQueueDepthSource(source: () => Promise<QueueDepth>): void {
    this.depthSource = source;
  }

  observeJob({ queue, name }: JobObservation, seconds: number): void {
    this.jobDuration.observe({ queue, name }, seconds);
  }

  recordJobFailure({ queue, name }: JobObservation): void {
    this.jobFailures.inc({ queue, name });
  }
}

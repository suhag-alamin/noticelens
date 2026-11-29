import { Inject, Injectable } from '@nestjs/common';
import { jobPayloadSchema } from '@tenderlens/shared';
import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import { JobHandler } from './job-handler';
import { JobRuntime } from './job-runtime';

const MAX_SAMPLE_DURATION_MS = 300_000;

export const sampleJobSchema = jobPayloadSchema.extend({
  durationMs: z.number().int().min(0).max(MAX_SAMPLE_DURATION_MS),
});

export const SAMPLE_QUEUE = 'eval';
export const SAMPLE_JOB_NAME = 'system.sample';

@Injectable()
export class SampleJobHandler extends JobHandler<typeof sampleJobSchema> {
  readonly queue = SAMPLE_QUEUE;
  readonly name = SAMPLE_JOB_NAME;
  protected readonly schema = sampleJobSchema;

  constructor(@Inject(JobRuntime) runtime: JobRuntime) {
    super(runtime);
  }

  protected async execute(payload: z.infer<typeof sampleJobSchema>): Promise<void> {
    await sleep(payload.durationMs);
  }
}

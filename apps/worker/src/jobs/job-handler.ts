import { type JobPayload, type QueueName, jobPayloadSchema } from '@noticelens/shared';
import { UnrecoverableError } from 'bullmq';
import type { z } from 'zod';
import type { JobRuntime } from './job-runtime';

export interface JobLike {
  id?: string | undefined;
  name: string;
  data: unknown;
  attemptsMade: number;
}

const NANOSECONDS_PER_MILLISECOND = 1_000_000n;

export abstract class JobHandler<S extends z.ZodType<JobPayload> = z.ZodType<JobPayload>> {
  abstract readonly queue: QueueName;
  abstract readonly name: string;
  protected abstract readonly schema: S;
  protected readonly schedulerJobs: boolean = false;

  constructor(private readonly runtime: JobRuntime) {}

  protected abstract execute(payload: z.infer<S>, job: JobLike): Promise<void>;

  async run(job: JobLike): Promise<void> {
    const { logger, metrics } = this.runtime;
    const observation = { queue: this.queue, name: this.name };
    const log = logger.child({
      queue: this.queue,
      jobName: this.name,
      jobId: job.id,
      attempt: job.attemptsMade + 1,
    });
    const startedAt = process.hrtime.bigint();
    const elapsedMs = (): number =>
      Number((process.hrtime.bigint() - startedAt) / NANOSECONDS_PER_MILLISECOND);

    log.info('job started');
    try {
      await this.execute(this.parse(job), job);
      metrics.observeJob(observation, elapsedMs() / 1000);
      log.info({ durationMs: elapsedMs() }, 'job finished');
    } catch (error) {
      metrics.observeJob(observation, elapsedMs() / 1000);
      metrics.recordJobFailure(observation);
      log.error({ err: error, durationMs: elapsedMs() }, 'job failed');
      throw error;
    }
  }

  private parse(job: JobLike): z.infer<S> {
    const keyed = jobPayloadSchema.safeParse(job.data);
    if (!keyed.success) {
      throw new UnrecoverableError('job payload must carry a valid jobKey');
    }
    if (!this.schedulerJobs && job.id !== keyed.data.jobKey) {
      throw new UnrecoverableError('job id must equal payload jobKey');
    }
    const parsed = this.schema.safeParse(job.data);
    if (!parsed.success) {
      throw new UnrecoverableError('job payload failed validation');
    }
    return parsed.data;
  }
}

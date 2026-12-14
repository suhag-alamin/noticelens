import {
  PROFILE_EXTRACT_JOB,
  defaultJobOptions,
  profileExtractionSchema,
  type JobStatus,
  type JobStatusDto,
  type ProfileExtractPayload,
} from '@noticelens/shared';
import { Queue, type Job } from 'bullmq';
import { Redis } from 'ioredis';
import type { Logger } from 'pino';

const FAILURE_SEPARATOR = ':';
const DEFAULT_FAILURE_CODE = 'EXTRACTION_FAILED';

function statusOf(state: string): JobStatus {
  if (state === 'completed') return 'completed';
  if (state === 'failed') return 'failed';
  if (state === 'active') return 'running';
  return 'queued';
}

function parseFailure(reason: string | undefined): { code: string; message: string } {
  const text = reason ?? '';
  const index = text.indexOf(FAILURE_SEPARATOR);
  const code = index > 0 ? text.slice(0, index) : '';
  if (/^[A-Z_]+$/.test(code)) return { code, message: text.slice(index + 1).trim() };
  return { code: DEFAULT_FAILURE_CODE, message: text || 'Extraction failed.' };
}

export async function jobToDto(job: Job): Promise<JobStatusDto> {
  const status = statusOf(await job.getState());
  const parsed =
    status === 'completed' && job.name === PROFILE_EXTRACT_JOB
      ? profileExtractionSchema.safeParse(job.returnvalue)
      : null;
  return {
    jobId: String(job.id),
    status,
    result: parsed?.success ? parsed.data : null,
    error: status === 'failed' ? parseFailure(job.failedReason) : null,
  };
}

export class ProfileQueueProducer {
  private readonly connection: Redis;
  private readonly queue: Queue;

  constructor(redisUrl: string, queuePrefix: string, logger: Logger) {
    this.connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
    this.connection.on('error', (err) => logger.warn({ err }, 'profile queue redis error'));
    this.queue = new Queue('profile', {
      connection: this.connection,
      prefix: queuePrefix,
      defaultJobOptions: defaultJobOptions('profile'),
    });
  }

  async enqueueExtract(payload: ProfileExtractPayload): Promise<string> {
    const existing = await this.queue.getJob(payload.jobKey);
    if (existing && (await existing.getState()) === 'failed') await existing.remove();
    await this.queue.add(PROFILE_EXTRACT_JOB, payload, { jobId: payload.jobKey });
    return payload.jobKey;
  }

  async getJob(jobId: string): Promise<Job | null> {
    return (await this.queue.getJob(jobId)) ?? null;
  }

  async close(): Promise<void> {
    await this.queue.close();
    this.connection.disconnect();
  }
}

import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { INGEST_JOB_FETCH_WINDOW, INGEST_SCHEDULED_JOB_KEY } from '@noticelens/shared';
import { QueueRegistry } from '../queue/queue.registry';

export const INGEST_SCHEDULER_ID = 'ingest.fetch-window.hourly';
export const INGEST_CRON_PATTERN = '7 * * * *';

@Injectable()
export class IngestScheduler implements OnApplicationBootstrap {
  constructor(@Inject(QueueRegistry) private readonly queues: QueueRegistry) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.queues.queue('ingest').upsertJobScheduler(
      INGEST_SCHEDULER_ID,
      { pattern: INGEST_CRON_PATTERN, tz: 'UTC' },
      {
        name: INGEST_JOB_FETCH_WINDOW,
        data: { jobKey: INGEST_SCHEDULED_JOB_KEY, kind: 'scheduled' },
      },
    );
  }
}

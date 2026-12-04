import { Prisma, type TenantTx, type WorkerClient } from '@noticelens/db';
import { QUEUE_NAMES, type JobPayload, type QueueName } from '@noticelens/shared';
import type { Logger } from 'pino';

export const OUTBOX_BATCH_SIZE = 100;
export const OUTBOX_INTERVAL_MS = 1_000;
const OUTBOX_TRANSACTION_TIMEOUT_MS = 30_000;
export const OUTBOX_MAX_ATTEMPTS = 10;
const MAX_RETRY_DELAY_SECONDS = 300;

export interface OutboxEntry {
  queue: QueueName;
  jobName: string;
  payload: JobPayload & Record<string, unknown>;
}

export async function enqueueOutbox(
  tx: TenantTx,
  entries: readonly OutboxEntry[],
): Promise<Set<string>> {
  if (entries.length === 0) return new Set();
  const values = entries.map(
    (entry) =>
      Prisma.sql`(${entry.queue}, ${entry.jobName}, ${entry.payload.jobKey}, ${JSON.stringify(entry.payload)}::jsonb)`,
  );
  const rows = await tx.$queryRaw<Array<{ jobKey: string }>>(Prisma.sql`
    insert into outbox (queue, job_name, job_key, payload)
    values ${Prisma.join(values)}
    on conflict (job_key) do update
      set status = 'pending', sent_at = null, attempts = 0, available_at = now(), payload = excluded.payload
      where outbox.status in ('sent', 'dead')
    returning job_key as "jobKey"
  `);
  return new Set(rows.map((row) => row.jobKey));
}

interface OutboxRow {
  id: bigint;
  queue: string;
  jobName: string;
  payload: JobPayload;
}

export type EnqueueJob = (
  queue: QueueName,
  jobName: string,
  payload: JobPayload,
) => Promise<unknown>;

export interface OutboxRelayOptions {
  db: Pick<WorkerClient, 'transaction'>;
  enqueue: EnqueueJob;
  logger: Logger;
  batchSize?: number;
  intervalMs?: number;
}

function isQueueName(value: string): value is QueueName {
  return (QUEUE_NAMES as readonly string[]).includes(value);
}

export class OutboxRelay {
  private readonly batchSize: number;
  private readonly intervalMs: number;
  private timer: NodeJS.Timeout | undefined;
  private running = false;
  private inFlight: Promise<void> = Promise.resolve();

  constructor(private readonly options: OutboxRelayOptions) {
    this.batchSize = options.batchSize ?? OUTBOX_BATCH_SIZE;
    this.intervalMs = options.intervalMs ?? OUTBOX_INTERVAL_MS;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.schedule(0);
  }

  async stop(): Promise<void> {
    this.running = false;
    if (this.timer) clearTimeout(this.timer);
    await this.inFlight;
  }

  async tick(): Promise<number> {
    return this.options.db.transaction(
      async (tx) => {
        const rows = await tx.$queryRaw<OutboxRow[]>(Prisma.sql`
        select id, queue, job_name as "jobName", payload
        from outbox
        where status = 'pending' and available_at <= now()
        order by id
        limit ${this.batchSize}
        for update skip locked
      `);
        const sent: bigint[] = [];
        const failed: bigint[] = [];
        for (const row of rows) {
          try {
            if (!isQueueName(row.queue)) throw new Error(`unknown queue ${row.queue}`);
            await this.options.enqueue(row.queue, row.jobName, row.payload);
            sent.push(row.id);
          } catch (error) {
            failed.push(row.id);
            this.options.logger.warn(
              { err: error, outboxId: String(row.id) },
              'outbox enqueue failed',
            );
          }
        }
        if (sent.length > 0) {
          await tx.$executeRaw(
            Prisma.sql`update outbox set status = 'sent', sent_at = now() where id = any(${sent}::bigint[])`,
          );
        }
        if (failed.length > 0) await this.markFailed(tx, failed);
        return sent.length;
      },
      { timeoutMs: OUTBOX_TRANSACTION_TIMEOUT_MS },
    );
  }

  private async markFailed(tx: TenantTx, ids: readonly bigint[]): Promise<void> {
    const rows = await tx.$queryRaw<
      Array<{ id: bigint; jobKey: string; queue: string; status: string }>
    >(Prisma.sql`
      update outbox
      set attempts = attempts + 1,
          status = case when attempts + 1 >= ${OUTBOX_MAX_ATTEMPTS} then 'dead' else status end,
          available_at = now() + (least(power(2, attempts), ${MAX_RETRY_DELAY_SECONDS}) * interval '1 second')
      where id = any(${ids}::bigint[])
      returning id, job_key as "jobKey", queue, status
    `);
    for (const row of rows.filter((entry) => entry.status === 'dead')) {
      this.options.logger.error(
        {
          outboxId: String(row.id),
          jobKey: row.jobKey,
          queue: row.queue,
          attempts: OUTBOX_MAX_ATTEMPTS,
        },
        'outbox row gave up after too many failed enqueues',
      );
    }
  }

  private schedule(delayMs: number): void {
    this.timer = setTimeout(() => {
      this.inFlight = this.loop();
    }, delayMs);
    this.timer.unref();
  }

  private async loop(): Promise<void> {
    let delay = this.intervalMs;
    try {
      const sent = await this.tick();
      if (sent >= this.batchSize) delay = 0;
    } catch (error) {
      this.options.logger.error({ err: error }, 'outbox relay tick failed');
    }
    if (this.running) this.schedule(delay);
  }
}

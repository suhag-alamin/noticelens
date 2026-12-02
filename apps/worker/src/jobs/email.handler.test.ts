import type { EmailTransport, OutgoingEmail } from '@noticelens/email';
import { describe, expect, it, vi } from 'vitest';
import { MetricsService } from '../metrics/metrics.service';
import { EmailSendHandler } from './email.handler';
import type { JobLike } from './job-handler';
import type { JobRuntime } from './job-runtime';

const quiet = (): unknown => ({
  info: () => undefined,
  error: () => undefined,
  warn: () => undefined,
  child: quiet,
});

function setup(send: EmailTransport['send'] = vi.fn().mockResolvedValue({ messageId: 'm1' })) {
  const transport: EmailTransport = { name: 'smtp', send };
  const runtime = { logger: quiet(), metrics: new MetricsService() } as unknown as JobRuntime;
  return { handler: new EmailSendHandler(runtime, transport), send };
}

const KEY = 'verify-user1-abcd1234';

const job = (overrides: Partial<JobLike> = {}): JobLike => ({
  id: KEY,
  name: 'email.send',
  data: {
    jobKey: KEY,
    to: 'ana@example.com',
    template: 'verify-email',
    props: { name: 'Ana', url: 'https://app.example.com/verify-email?token=t0k' },
  },
  attemptsMade: 0,
  ...overrides,
});

describe('EmailSendHandler', () => {
  it('renders the template and sends it once with the job key as idempotency key', async () => {
    const { handler, send } = setup();

    await handler.run(job());

    expect(send).toHaveBeenCalledTimes(1);
    const [message, key] = vi.mocked(send).mock.calls[0] as [OutgoingEmail, string];
    expect(message.to).toBe('ana@example.com');
    expect(message.html).toContain('token=t0k');
    expect(message.text).toContain('token=t0k');
    expect(key).toBe(KEY);
  });

  it('listens on the email queue', () => {
    const { handler } = setup();

    expect(handler.queue).toBe('email');
    expect(handler.name).toBe('email.send');
  });

  it('rejects an unknown template without sending', async () => {
    const { handler, send } = setup();

    await expect(
      handler.run(job({ data: { jobKey: KEY, to: 'a@b.co', template: 'spam', props: {} } })),
    ).rejects.toThrow();

    expect(send).not.toHaveBeenCalled();
  });

  it('rejects a job whose id differs from its key', async () => {
    const { handler, send } = setup();

    await expect(handler.run(job({ id: 'other-key' }))).rejects.toThrow();

    expect(send).not.toHaveBeenCalled();
  });

  it('propagates transport failures so the queue retries', async () => {
    const { handler } = setup(vi.fn().mockRejectedValue(new Error('smtp down')));

    await expect(handler.run(job())).rejects.toThrow('smtp down');
  });
});

import { describe, expect, it, vi } from 'vitest';
import { createEmailTransport, createResendTransport, createSmtpTransport } from './transport';

const message = { to: 'ana@example.com', subject: 'Hi', html: '<p>Hi</p>', text: 'Hi' };

describe('createEmailTransport', () => {
  it('selects smtp for mailpit', () => {
    const transport = createEmailTransport({
      kind: 'smtp',
      from: 'TenderLens <no-reply@tenderlens.test>',
      host: '127.0.0.1',
      port: 1025,
    });

    expect(transport.name).toBe('smtp');
  });

  it('requires an api key for resend', () => {
    expect(() =>
      createEmailTransport({
        kind: 'resend',
        from: 'TenderLens <no-reply@tenderlens.test>',
        apiKey: '',
      }),
    ).toThrow(/RESEND_API_KEY/);
  });
});

describe('smtp transport', () => {
  it('sends through the injected mailer with the configured sender', async () => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const transport = createSmtpTransport(
      { kind: 'smtp', from: 'TenderLens <no-reply@tenderlens.test>', host: 'h', port: 1 },
      { sendMail },
    );

    const result = await transport.send(message);

    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'TenderLens <no-reply@tenderlens.test>',
        to: 'ana@example.com',
      }),
    );
    expect(result.messageId).toBe('m1');
  });
});

describe('resend transport', () => {
  it('sends through the injected client and returns the provider id', async () => {
    const send = vi.fn().mockResolvedValue({ data: { id: 'r1' }, error: null });
    const transport = createResendTransport(
      { kind: 'resend', from: 'TenderLens <no-reply@tenderlens.test>', apiKey: 'k' },
      { emails: { send } },
    );

    const result = await transport.send(message, 'job-1');

    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'TenderLens <no-reply@tenderlens.test>',
        to: 'ana@example.com',
      }),
      { idempotencyKey: 'job-1' },
    );
    expect(result.messageId).toBe('r1');
  });

  it('throws when resend reports an error', async () => {
    const send = vi.fn().mockResolvedValue({ data: null, error: { message: 'rate limited' } });
    const transport = createResendTransport(
      { kind: 'resend', from: 'a@b.c', apiKey: 'k' },
      { emails: { send } },
    );

    await expect(transport.send(message)).rejects.toThrow('rate limited');
  });
});

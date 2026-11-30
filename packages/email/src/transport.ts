import nodemailer from 'nodemailer';
import { Resend } from 'resend';

export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface SentEmail {
  messageId: string;
}

export interface EmailTransport {
  readonly name: 'smtp' | 'resend';
  send(message: OutgoingEmail, idempotencyKey?: string): Promise<SentEmail>;
}

export interface SmtpConfig {
  kind: 'smtp';
  from: string;
  host: string;
  port: number;
}

export interface ResendConfig {
  kind: 'resend';
  from: string;
  apiKey: string;
}

export type EmailTransportConfig = SmtpConfig | ResendConfig;

interface Mailer {
  sendMail(options: { from: string } & OutgoingEmail): Promise<{ messageId: string }>;
}

interface ResendLike {
  emails: {
    send(
      payload: { from: string } & OutgoingEmail,
      options?: { idempotencyKey: string },
    ): Promise<{ data: { id: string } | null; error: { message: string } | null }>;
  };
}

export function createSmtpTransport(
  config: SmtpConfig,
  mailer: Mailer = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: false,
  }),
): EmailTransport {
  return {
    name: 'smtp',
    async send(message) {
      const info = await mailer.sendMail({ from: config.from, ...message });
      return { messageId: info.messageId };
    },
  };
}

export function createResendTransport(
  config: ResendConfig,
  client: ResendLike = new Resend(config.apiKey),
): EmailTransport {
  return {
    name: 'resend',
    async send(message, idempotencyKey) {
      const { data, error } = await client.emails.send(
        { from: config.from, ...message },
        idempotencyKey ? { idempotencyKey } : undefined,
      );
      if (error || !data) {
        throw new Error(error?.message ?? 'Resend returned no message id');
      }
      return { messageId: data.id };
    },
  };
}

export function createEmailTransport(config: EmailTransportConfig): EmailTransport {
  if (config.kind === 'smtp') {
    return createSmtpTransport(config);
  }
  if (!config.apiKey) {
    throw new Error('RESEND_API_KEY is required for the resend transport');
  }
  return createResendTransport(config);
}

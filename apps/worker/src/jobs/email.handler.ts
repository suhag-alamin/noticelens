import { Inject, Injectable } from '@nestjs/common';
import { type EmailTransport, renderEmail } from '@tenderlens/email';
import { emailJobSchema } from '@tenderlens/shared';
import type { z } from 'zod';
import { EMAIL_TRANSPORT } from '../tokens';
import { JobHandler } from './job-handler';
import { JobRuntime } from './job-runtime';

export const EMAIL_JOB_NAME = 'email.send';

@Injectable()
export class EmailSendHandler extends JobHandler<typeof emailJobSchema> {
  readonly queue = 'email' as const;
  readonly name = EMAIL_JOB_NAME;
  protected readonly schema = emailJobSchema;

  constructor(
    @Inject(JobRuntime) runtime: JobRuntime,
    @Inject(EMAIL_TRANSPORT) private readonly transport: EmailTransport,
  ) {
    super(runtime);
  }

  protected async execute(payload: z.infer<typeof emailJobSchema>): Promise<void> {
    const { subject, html, text } = await renderEmail(payload);
    await this.transport.send({ to: payload.to, subject, html, text }, payload.jobKey);
  }
}

import { render } from '@react-email/render';
import type { EmailJob } from '@noticelens/shared';
import type { ReactElement } from 'react';
import { Invite, inviteSubject } from './templates/invite';
import { NEW_DEVICE_SUBJECT, NewDeviceSignIn } from './templates/new-device-sign-in';
import { RESET_PASSWORD_SUBJECT, ResetPassword } from './templates/reset-password';
import { VERIFY_EMAIL_SUBJECT, VerifyEmail } from './templates/verify-email';

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

function build(job: EmailJob): { subject: string; element: ReactElement } {
  switch (job.template) {
    case 'verify-email':
      return { subject: VERIFY_EMAIL_SUBJECT, element: <VerifyEmail {...job.props} /> };
    case 'reset-password':
      return { subject: RESET_PASSWORD_SUBJECT, element: <ResetPassword {...job.props} /> };
    case 'new-device-sign-in':
      return { subject: NEW_DEVICE_SUBJECT, element: <NewDeviceSignIn {...job.props} /> };
    case 'invite':
      return {
        subject: inviteSubject(job.props.workspaceName),
        element: <Invite {...job.props} />,
      };
  }
}

export async function renderEmail(job: EmailJob): Promise<RenderedEmail> {
  const { subject, element } = build(job);
  const [html, text] = await Promise.all([render(element), render(element, { plainText: true })]);
  return { subject, html, text };
}

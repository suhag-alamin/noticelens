import { describe, expect, it } from 'vitest';
import type { EmailJob } from '@noticelens/shared';
import { renderEmail } from './render';

const EM_DASH = String.fromCodePoint(0x2014);
const URL_WITH_TOKEN = 'https://app.example.com/verify-email?token=abc123';

const jobs: Record<EmailJob['template'], EmailJob> = {
  'verify-email': {
    jobKey: 'k1',
    to: 'ana@example.com',
    template: 'verify-email',
    props: { name: 'Ana', url: URL_WITH_TOKEN },
  },
  'reset-password': {
    jobKey: 'k2',
    to: 'ana@example.com',
    template: 'reset-password',
    props: { name: 'Ana', url: 'https://app.example.com/reset-password?token=xyz' },
  },
  'new-device-sign-in': {
    jobKey: 'k3',
    to: 'ana@example.com',
    template: 'new-device-sign-in',
    props: {
      name: 'Ana',
      device: 'Firefox on Linux',
      ip: '203.0.113.9',
      time: '2026-11-30 09:00 UTC',
    },
  },
  invite: {
    jobKey: 'k4',
    to: 'ana@example.com',
    template: 'invite',
    props: {
      inviterName: 'Bo',
      workspaceName: 'Acme GmbH',
      url: 'https://app.example.com/invite/tok',
    },
  },
};

describe('renderEmail', () => {
  it.each(Object.keys(jobs) as EmailJob['template'][])(
    'renders %s with subject, html and text',
    async (template) => {
      const rendered = await renderEmail(jobs[template]);

      expect(rendered.subject.length).toBeGreaterThan(3);
      expect(rendered.html).toContain('<html');
      expect(rendered.text.length).toBeGreaterThan(10);
    },
  );

  it('puts the verification link in both html and text', async () => {
    const rendered = await renderEmail(jobs['verify-email']);

    expect(rendered.html).toContain('token=abc123');
    expect(rendered.text).toContain(URL_WITH_TOKEN);
  });

  it('escapes user supplied names in html', async () => {
    const rendered = await renderEmail({
      jobKey: 'k5',
      to: 'ana@example.com',
      template: 'verify-email',
      props: { name: '<script>alert(1)</script>', url: URL_WITH_TOKEN },
    });

    expect(rendered.html).not.toContain('<script>alert(1)</script>');
    expect(rendered.html).toContain('&lt;script&gt;');
  });

  it('never uses em dashes in copy', async () => {
    for (const job of Object.values(jobs)) {
      const rendered = await renderEmail(job);

      expect(rendered.subject + rendered.html + rendered.text).not.toContain(EM_DASH);
    }
  });

  it('names the workspace in the invite subject', async () => {
    const rendered = await renderEmail(jobs.invite);

    expect(rendered.subject).toContain('Acme GmbH');
  });
});

import { describe, expect, it } from 'vitest';
import { emailJobSchema } from './email';

describe('email job schema', () => {
  const base = { jobKey: 'verify-abc-1234abcd', to: 'ana@example.com' };

  it('accepts a verification email', () => {
    const result = emailJobSchema.safeParse({
      ...base,
      template: 'verify-email',
      props: { name: 'Ana', url: 'https://app.example.com/verify?token=x' },
    });

    expect(result.success).toBe(true);
  });

  it('rejects an unknown template', () => {
    expect(emailJobSchema.safeParse({ ...base, template: 'spam', props: {} }).success).toBe(false);
  });

  it('rejects an invalid recipient and missing props', () => {
    expect(
      emailJobSchema.safeParse({ ...base, to: 'nope', template: 'verify-email', props: {} })
        .success,
    ).toBe(false);
    expect(emailJobSchema.safeParse({ ...base, template: 'reset-password' }).success).toBe(false);
  });

  it('rejects a job key BullMQ cannot use', () => {
    const result = emailJobSchema.safeParse({
      jobKey: 'verify:abc',
      to: 'ana@example.com',
      template: 'verify-email',
      props: { name: 'Ana', url: 'https://app.example.com/x' },
    });

    expect(result.success).toBe(false);
  });
});

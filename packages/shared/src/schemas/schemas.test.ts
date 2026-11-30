import { describe, expect, it } from 'vitest';
import {
  backupCodeSchema,
  loginSchema,
  resetPasswordSchema,
  signupSchema,
  twoFactorSchema,
} from './auth';
import { preferencesStepSchema, profileStepSchema } from './onboarding';

describe('auth schemas', () => {
  it('rejects an invalid email with a readable message', () => {
    const result = loginSchema.safeParse({ email: 'nope', password: 'x' });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('Enter a valid email address.');
  });

  it('requires accepting the terms on sign up', () => {
    const result = signupSchema.safeParse({
      name: 'Ana Krause',
      email: 'ana@example.com',
      password: 'longenough1',
      acceptTerms: false,
    });

    expect(result.success).toBe(false);
  });

  it('rejects weak passwords', () => {
    const result = signupSchema.safeParse({
      name: 'Ana',
      email: 'ana@example.com',
      password: 'short1',
      acceptTerms: true,
    });

    expect(result.success).toBe(false);
  });

  it('applies no composition rules beyond length', () => {
    const base = { name: 'Ana', email: 'ana@example.com', acceptTerms: true };

    expect(signupSchema.safeParse({ ...base, password: 'abcdefghijkl' }).success).toBe(true);
    expect(signupSchema.safeParse({ ...base, password: '1234567890' }).success).toBe(true);
    expect(signupSchema.safeParse({ ...base, password: 'a'.repeat(128) }).success).toBe(true);
    expect(signupSchema.safeParse({ ...base, password: 'a'.repeat(129) }).success).toBe(false);
  });

  it('accepts a backup code and trims it', () => {
    expect(backupCodeSchema.safeParse({ code: ' abcde-12345 ' }).data?.code).toBe('abcde-12345');
    expect(backupCodeSchema.safeParse({ code: '' }).success).toBe(false);
  });

  it('flags mismatched password confirmation on the confirm field', () => {
    const result = resetPasswordSchema.safeParse({
      password: 'longenough1',
      confirm: 'different11',
    });

    expect(result.error?.issues[0]?.path).toEqual(['confirm']);
  });

  it('accepts exactly six digits for the 2FA code', () => {
    expect(twoFactorSchema.safeParse({ code: '123456' }).success).toBe(true);
    expect(twoFactorSchema.safeParse({ code: '12345' }).success).toBe(false);
    expect(twoFactorSchema.safeParse({ code: '12345a' }).success).toBe(false);
  });
});

describe('onboarding schemas', () => {
  it('requires at least one service', () => {
    const result = profileStepSchema.safeParse({
      summary: 'A company that builds accessible websites.',
      services: [],
      sectors: [],
      technologies: [],
      certifications: [],
    });

    expect(result.success).toBe(false);
  });

  it('rejects a maximum value below the minimum', () => {
    const result = preferencesStepSchema.safeParse({
      countries: ['DE'],
      valueMinEur: 100_000,
      valueMaxEur: 50_000,
      cpvCodes: ['72413000'],
    });

    expect(result.error?.issues[0]?.path).toEqual(['valueMaxEur']);
  });

  it('rejects malformed CPV codes', () => {
    const result = preferencesStepSchema.safeParse({
      countries: ['DE'],
      valueMinEur: 0,
      valueMaxEur: 10,
      cpvCodes: ['7241'],
    });

    expect(result.success).toBe(false);
  });
});

import { z } from 'zod';

const MIN_PASSWORD_LENGTH = 10;
const MAX_PASSWORD_LENGTH = 128;
const TWO_FACTOR_LENGTH = 6;

const email = z
  .string()
  .trim()
  .min(1, 'Enter your email address.')
  .email('Enter a valid email address.');

const newPassword = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters.`)
  .max(MAX_PASSWORD_LENGTH, `Use at most ${MAX_PASSWORD_LENGTH} characters.`);

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password.'),
});

export const signupSchema = z.object({
  name: z.string().trim().min(2, 'Enter your name.'),
  email,
  password: newPassword,
  acceptTerms: z.literal(true, { error: 'Accept the terms to continue.' }),
});

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z
  .object({ password: newPassword, confirm: z.string().min(1, 'Repeat your new password.') })
  .refine((value) => value.password === value.confirm, {
    path: ['confirm'],
    message: 'The passwords do not match.',
  });

export const twoFactorSchema = z.object({
  code: z
    .string()
    .regex(
      new RegExp(`^[0-9]{${TWO_FACTOR_LENGTH}}$`),
      `Enter the ${TWO_FACTOR_LENGTH}-digit code.`,
    ),
});

export const backupCodeSchema = z.object({
  code: z.string().trim().min(1, 'Enter a backup code.').max(64, 'Enter a valid backup code.'),
});

export const inviteAcceptSchema = z.object({
  name: z.string().trim().min(2, 'Enter your name.'),
  password: newPassword,
});

export type LoginInput = z.infer<typeof loginSchema>;
export type SignupInput = z.infer<typeof signupSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type TwoFactorInput = z.infer<typeof twoFactorSchema>;
export type BackupCodeInput = z.infer<typeof backupCodeSchema>;
export type InviteAcceptInput = z.infer<typeof inviteAcceptSchema>;

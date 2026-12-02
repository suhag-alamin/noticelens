'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  backupCodeSchema,
  forgotPasswordSchema,
  inviteAcceptSchema,
  resetPasswordSchema,
  twoFactorSchema,
  type BackupCodeInput,
  type ForgotPasswordInput,
  type InviteAcceptInput,
  type ResetPasswordInput,
  type TwoFactorInput,
} from '@noticelens/shared';
import { Button, buttonVariants } from '@/components/ui/button';
import { Field, fieldAria } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import type { ScreenState } from '@/lib/force-state';
import { AuthHeading } from './auth-shell';
import { authApi } from '@/lib/api/auth';
import {
  FormError,
  PASSWORD_HINT,
  PasswordInput,
  SubmitButton,
  useForcedFormState,
  wait,
} from './auth-parts';

export function ForgotPasswordForm({ forced }: { forced: ScreenState | null }) {
  const { isLoading, error, requestId, setIsSubmitting, fail, clear } = useForcedFormState(forced);
  const [sentTo, setSentTo] = React.useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotPasswordInput>({ resolver: zodResolver(forgotPasswordSchema) });

  const onSubmit = async (values: ForgotPasswordInput) => {
    clear();
    setIsSubmitting(true);
    try {
      await authApi.requestPasswordReset(values.email);
      setSentTo(values.email);
    } catch (cause) {
      fail(cause);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (sentTo) {
    return (
      <>
        <AuthHeading
          title="Check your email"
          description={`If an account exists for ${sentTo}, we sent a reset link. It is valid for 30 minutes.`}
        />
        <Link
          href="/login"
          className={buttonVariants({ variant: 'secondary', size: 'lg' }) + ' w-full'}
        >
          Back to log in
        </Link>
      </>
    );
  }

  return (
    <>
      <AuthHeading
        title="Forgot your password?"
        description="Enter your email and we will send a reset link."
      />
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
        {error ? <FormError message={error} requestId={requestId} /> : null}
        <Field id="fp-email" label="Email" error={errors.email?.message}>
          <Input
            type="email"
            autoComplete="email"
            {...fieldAria('fp-email', errors.email?.message)}
            {...register('email')}
          />
        </Field>
        <SubmitButton isLoading={isLoading} loadingLabel="Sending">
          Send reset link
        </SubmitButton>
        <Link
          href="/login"
          className="text-center text-sm text-accent underline underline-offset-4"
        >
          Back to log in
        </Link>
      </form>
    </>
  );
}

export function ResetPasswordForm({
  forced,
  token,
}: {
  forced: ScreenState | null;
  token: string | undefined;
}) {
  const router = useRouter();
  const { isLoading, error, requestId, setIsSubmitting, fail, clear } = useForcedFormState(forced);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ResetPasswordInput>({ resolver: zodResolver(resetPasswordSchema) });

  const onSubmit = async (values: ResetPasswordInput) => {
    clear();
    if (!token) {
      fail(new Error('missing token'));
      return;
    }
    setIsSubmitting(true);
    try {
      await authApi.resetPassword({ newPassword: values.password, token });
      router.push('/login?reset=1');
    } catch (cause) {
      fail(cause);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <AuthHeading
        title="Choose a new password"
        description="You will be signed out on all other devices."
      />
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
        {error ? <FormError message={error} requestId={requestId} /> : null}
        {token ? null : (
          <FormError message="This reset link is incomplete. Request a new one from the log in page." />
        )}
        <Field
          id="rp-password"
          label="New password"
          error={errors.password?.message}
          hint={PASSWORD_HINT}
        >
          <PasswordInput
            autoComplete="new-password"
            {...fieldAria('rp-password', errors.password?.message, 'hint')}
            {...register('password')}
          />
        </Field>
        <Field id="rp-confirm" label="Repeat new password" error={errors.confirm?.message}>
          <PasswordInput
            autoComplete="new-password"
            {...fieldAria('rp-confirm', errors.confirm?.message)}
            {...register('confirm')}
          />
        </Field>
        <SubmitButton isLoading={isLoading} loadingLabel="Saving">
          Set new password
        </SubmitButton>
      </form>
    </>
  );
}

export function TwoFactorForm({
  forced,
  returnTo,
}: {
  forced: ScreenState | null;
  returnTo: string;
}) {
  const router = useRouter();
  const { isLoading, error, requestId, setIsSubmitting, fail, clear } = useForcedFormState(forced);
  const [useBackupCode, setUseBackupCode] = React.useState(false);
  const codeForm = useForm<TwoFactorInput>({ resolver: zodResolver(twoFactorSchema) });
  const backupForm = useForm<BackupCodeInput>({ resolver: zodResolver(backupCodeSchema) });

  const finish = async (verify: () => Promise<unknown>) => {
    clear();
    setIsSubmitting(true);
    try {
      await verify();
      router.push(returnTo);
      router.refresh();
    } catch (cause) {
      fail(cause);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <AuthHeading
        title="Two-factor authentication"
        description={
          useBackupCode
            ? 'Enter one of your backup codes. Each code works once.'
            : 'Enter the 6-digit code from your authenticator app.'
        }
      />
      {useBackupCode ? (
        <form
          onSubmit={backupForm.handleSubmit((values) =>
            finish(() => authApi.verifyBackupCode(values.code)),
          )}
          noValidate
          className="flex flex-col gap-4"
        >
          {error ? <FormError message={error} requestId={requestId} /> : null}
          <Field
            id="tf-backup"
            label="Backup code"
            error={backupForm.formState.errors.code?.message}
          >
            <Input
              autoComplete="off"
              className="font-mono"
              {...fieldAria('tf-backup', backupForm.formState.errors.code?.message)}
              {...backupForm.register('code')}
            />
          </Field>
          <SubmitButton isLoading={isLoading} loadingLabel="Verifying">
            Verify and continue
          </SubmitButton>
        </form>
      ) : (
        <form
          onSubmit={codeForm.handleSubmit((values) =>
            finish(() => authApi.verifyTotp(values.code)),
          )}
          noValidate
          className="flex flex-col gap-4"
        >
          {error ? <FormError message={error} requestId={requestId} /> : null}
          <Field
            id="tf-code"
            label="Authentication code"
            error={codeForm.formState.errors.code?.message}
          >
            <Input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              className="text-center font-mono text-lg tracking-[0.4em]"
              {...fieldAria('tf-code', codeForm.formState.errors.code?.message)}
              {...codeForm.register('code')}
            />
          </Field>
          <SubmitButton isLoading={isLoading} loadingLabel="Verifying">
            Verify and continue
          </SubmitButton>
        </form>
      )}
      <div className="mt-4 flex flex-col gap-2">
        <Button
          type="button"
          variant="ghost"
          onClick={() => setUseBackupCode((current) => !current)}
        >
          {useBackupCode ? 'Use an authenticator code' : 'Use a backup code'}
        </Button>
        <Button type="button" variant="ghost" onClick={() => router.push('/login')}>
          Use a different account
        </Button>
      </div>
    </>
  );
}

export function InviteForm({ forced, token }: { forced: ScreenState | null; token: string }) {
  const router = useRouter();
  const { isLoading, error, requestId, setIsSubmitting, clear } = useForcedFormState(forced);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<InviteAcceptInput>({ resolver: zodResolver(inviteAcceptSchema) });

  if (forced === 'denied' || token === 'expired') {
    return (
      <>
        <AuthHeading
          title="This invitation is no longer valid"
          description="It may have expired or been used already. Ask the workspace admin to send a new one."
        />
        <FormError message="INVITE_INVALID: the invitation link cannot be used." />
        <Link
          href="/login"
          className={buttonVariants({ variant: 'secondary', size: 'lg' }) + ' mt-4 w-full'}
        >
          Go to log in
        </Link>
      </>
    );
  }

  const onSubmit = async () => {
    clear();
    setIsSubmitting(true);
    await wait();
    setIsSubmitting(false);
    router.push('/app');
  };

  return (
    <>
      <AuthHeading
        title="Join Nordlicht Digital"
        description="Jonas Weber invited you as a member. Create your account to accept."
      />
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
        {error ? <FormError message={error} requestId={requestId} /> : null}
        <Field id="iv-name" label="Full name" error={errors.name?.message}>
          <Input
            autoComplete="name"
            {...fieldAria('iv-name', errors.name?.message)}
            {...register('name')}
          />
        </Field>
        <Field
          id="iv-password"
          label="Password"
          error={errors.password?.message}
          hint={PASSWORD_HINT}
        >
          <PasswordInput
            autoComplete="new-password"
            {...fieldAria('iv-password', errors.password?.message, 'hint')}
            {...register('password')}
          />
        </Field>
        <SubmitButton isLoading={isLoading} loadingLabel="Joining">
          Accept invitation
        </SubmitButton>
      </form>
    </>
  );
}

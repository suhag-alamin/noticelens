'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  forgotPasswordSchema,
  inviteAcceptSchema,
  resetPasswordSchema,
  twoFactorSchema,
  type ForgotPasswordInput,
  type InviteAcceptInput,
  type ResetPasswordInput,
  type TwoFactorInput,
} from '@tenderlens/shared';
import { Button, buttonVariants } from '@/components/ui/button';
import { Field, fieldAria } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import type { ScreenState } from '@/lib/force-state';
import { AuthHeading } from './auth-shell';
import { FormError, PasswordInput, SubmitButton, useForcedFormState, wait } from './auth-parts';

const PASSWORD_HINT = 'At least 10 characters with a letter and a number.';
const EXPIRED_CODE = '000000';

export function ForgotPasswordForm({ forced }: { forced: ScreenState | null }) {
  const { isLoading, error, setIsSubmitting, setError } = useForcedFormState(forced);
  const [sentTo, setSentTo] = React.useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotPasswordInput>({ resolver: zodResolver(forgotPasswordSchema) });

  const onSubmit = async (values: ForgotPasswordInput) => {
    setError(null);
    setIsSubmitting(true);
    await wait();
    setIsSubmitting(false);
    setSentTo(values.email);
  };

  if (sentTo) {
    return (
      <>
        <AuthHeading
          title="Check your email"
          description={`If an account exists for ${sentTo}, we sent a reset link. It is valid for 1 hour.`}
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
        {error ? <FormError message={error} /> : null}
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

export function ResetPasswordForm({ forced }: { forced: ScreenState | null }) {
  const router = useRouter();
  const { isLoading, error, setIsSubmitting, setError } = useForcedFormState(forced);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ResetPasswordInput>({ resolver: zodResolver(resetPasswordSchema) });

  const onSubmit = async () => {
    setError(null);
    setIsSubmitting(true);
    await wait();
    setIsSubmitting(false);
    router.push('/login');
  };

  return (
    <>
      <AuthHeading
        title="Choose a new password"
        description="You will be signed out on all other devices."
      />
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
        {error ? <FormError message={error} /> : null}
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

export function TwoFactorForm({ forced }: { forced: ScreenState | null }) {
  const router = useRouter();
  const { isLoading, error, setIsSubmitting, setError } = useForcedFormState(forced);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<TwoFactorInput>({ resolver: zodResolver(twoFactorSchema) });

  const onSubmit = async (values: TwoFactorInput) => {
    setError(null);
    setIsSubmitting(true);
    await wait();
    setIsSubmitting(false);
    if (values.code === EXPIRED_CODE) {
      setError('That code is not valid or has expired. Enter the newest code.');
      return;
    }
    router.push('/app');
  };

  return (
    <>
      <AuthHeading
        title="Two-factor authentication"
        description="Enter the 6-digit code from your authenticator app."
      />
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
        {error ? <FormError message={error} /> : null}
        <Field id="tf-code" label="Authentication code" error={errors.code?.message}>
          <Input
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            className="text-center font-mono text-lg tracking-[0.4em]"
            {...fieldAria('tf-code', errors.code?.message)}
            {...register('code')}
          />
        </Field>
        <SubmitButton isLoading={isLoading} loadingLabel="Verifying">
          Verify and continue
        </SubmitButton>
        <Button type="button" variant="ghost" onClick={() => router.push('/login')}>
          Use a different account
        </Button>
      </form>
    </>
  );
}

export function InviteForm({ forced, token }: { forced: ScreenState | null; token: string }) {
  const router = useRouter();
  const { isLoading, error, setIsSubmitting, setError } = useForcedFormState(forced);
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
    setError(null);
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
        {error ? <FormError message={error} /> : null}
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

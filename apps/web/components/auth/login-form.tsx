'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, type LoginInput } from '@tenderlens/shared';
import { Button } from '@/components/ui/button';
import { Field, fieldAria } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { authApi } from '@/lib/api/auth';
import { ApiClientError } from '@/lib/api/client';
import type { ScreenState } from '@/lib/force-state';
import { AuthHeading } from './auth-shell';
import { FormError, PasswordInput, SubmitButton, useForcedFormState } from './auth-parts';

interface LoginFormProps {
  forced: ScreenState | null;
  returnTo: string;
  notice?: string | undefined;
}

export function LoginForm({ forced, returnTo, notice }: LoginFormProps) {
  const router = useRouter();
  const { isLoading, error, requestId, setIsSubmitting, fail, clear } = useForcedFormState(forced);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginInput>({ resolver: zodResolver(loginSchema) });

  const onSubmit = async (values: LoginInput) => {
    clear();
    setIsSubmitting(true);
    try {
      const result = await authApi.signIn(values);
      const next = result?.twoFactorRedirect
        ? `/2fa?returnTo=${encodeURIComponent(returnTo)}`
        : returnTo;
      router.push(next);
      router.refresh();
    } catch (cause) {
      if (cause instanceof ApiClientError && cause.code === 'EMAIL_NOT_VERIFIED') {
        router.push(`/verify-email?email=${encodeURIComponent(values.email)}`);
        return;
      }
      fail(cause);
    } finally {
      setIsSubmitting(false);
    }
  };

  const continueWithGoogle = async () => {
    clear();
    try {
      const url = await authApi.signInWithGoogle(returnTo);
      if (url?.startsWith('https://')) window.location.assign(url);
      else throw new Error('Google sign-in is not available.');
    } catch (cause) {
      fail(cause);
    }
  };

  return (
    <>
      <AuthHeading title="Log in" description="Welcome back. Pick up where you left off." />
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
        {notice ? (
          <p
            role="status"
            className="rounded-lg border border-border bg-surface-raised p-3 text-sm"
          >
            {notice}
          </p>
        ) : null}
        {error ? <FormError message={error} requestId={requestId} /> : null}
        <Button type="button" variant="secondary" size="lg" onClick={continueWithGoogle}>
          Continue with Google
        </Button>
        <p className="text-center text-sm text-ink-muted">or use your email</p>
        <Field id="login-email" label="Email" error={errors.email?.message}>
          <Input
            type="email"
            autoComplete="email"
            {...fieldAria('login-email', errors.email?.message)}
            {...register('email')}
          />
        </Field>
        <Field id="login-password" label="Password" error={errors.password?.message}>
          <PasswordInput
            autoComplete="current-password"
            {...fieldAria('login-password', errors.password?.message)}
            {...register('password')}
          />
        </Field>
        <Link
          href="/forgot-password"
          className="w-fit rounded-sm text-sm text-accent underline underline-offset-4"
        >
          Forgot your password?
        </Link>
        <SubmitButton isLoading={isLoading} loadingLabel="Logging in">
          Log in
        </SubmitButton>
        <p className="text-center text-sm text-ink-muted">
          New to TenderLens?{' '}
          <Link href="/signup" className="text-accent underline underline-offset-4">
            Start free
          </Link>
        </p>
      </form>
    </>
  );
}

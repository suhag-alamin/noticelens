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
import type { ScreenState } from '@/lib/force-state';
import { AuthHeading } from './auth-shell';
import { FormError, PasswordInput, SubmitButton, useForcedFormState, wait } from './auth-parts';

const WRONG_PASSWORD = 'wrong';

export function LoginForm({ forced }: { forced: ScreenState | null }) {
  const router = useRouter();
  const { isLoading, error, setIsSubmitting, setError } = useForcedFormState(forced);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginInput>({ resolver: zodResolver(loginSchema) });

  const onSubmit = async (values: LoginInput) => {
    setError(null);
    setIsSubmitting(true);
    await wait();
    setIsSubmitting(false);
    if (values.password === WRONG_PASSWORD) {
      setError('Email or password is incorrect.');
      return;
    }
    router.push(values.email.includes('2fa') ? '/2fa' : '/app');
  };

  return (
    <>
      <AuthHeading title="Log in" description="Welcome back. Pick up where you left off." />
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
        {error ? <FormError message={error} /> : null}
        <Button type="button" variant="secondary" size="lg" onClick={() => router.push('/app')}>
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
        <p className="text-center text-xs text-ink-muted">
          Demo tip: use the password &quot;wrong&quot; to see the error state, or an email
          containing &quot;2fa&quot; for the 2FA step.
        </p>
      </form>
    </>
  );
}

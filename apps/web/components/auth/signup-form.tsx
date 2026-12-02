'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { signupSchema, type SignupInput } from '@noticelens/shared';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, fieldAria } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { ScreenState } from '@/lib/force-state';
import { AuthHeading } from './auth-shell';
import { authApi } from '@/lib/api/auth';
import {
  FormError,
  PASSWORD_HINT,
  PasswordInput,
  SubmitButton,
  useForcedFormState,
} from './auth-parts';

export function SignupForm({ forced }: { forced: ScreenState | null }) {
  const router = useRouter();
  const { isLoading, error, requestId, setIsSubmitting, fail, clear } = useForcedFormState(forced);
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<SignupInput>({
    resolver: zodResolver(signupSchema),
    defaultValues: { name: '', email: '', password: '' },
  });

  const onSubmit = async (values: SignupInput) => {
    clear();
    setIsSubmitting(true);
    try {
      await authApi.signUp({ name: values.name, email: values.email, password: values.password });
      router.push(`/verify-email?email=${encodeURIComponent(values.email)}`);
    } catch (cause) {
      fail(cause);
    } finally {
      setIsSubmitting(false);
    }
  };

  const signUpWithGoogle = async () => {
    clear();
    try {
      const url = await authApi.signInWithGoogle('/app');
      if (url?.startsWith('https://')) window.location.assign(url);
      else throw new Error('Google sign-in is not available.');
    } catch (cause) {
      fail(cause);
    }
  };

  return (
    <>
      <AuthHeading title="Create your account" description="Free plan, no card needed." />
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
        {error ? <FormError message={error} requestId={requestId} /> : null}
        <Button type="button" variant="secondary" size="lg" onClick={signUpWithGoogle}>
          Sign up with Google
        </Button>
        <p className="text-center text-sm text-ink-muted">or use your email</p>
        <Field id="su-name" label="Full name" error={errors.name?.message}>
          <Input
            autoComplete="name"
            {...fieldAria('su-name', errors.name?.message)}
            {...register('name')}
          />
        </Field>
        <Field id="su-email" label="Work email" error={errors.email?.message}>
          <Input
            type="email"
            autoComplete="email"
            {...fieldAria('su-email', errors.email?.message)}
            {...register('email')}
          />
        </Field>
        <Field
          id="su-password"
          label="Password"
          error={errors.password?.message}
          hint={PASSWORD_HINT}
        >
          <PasswordInput
            autoComplete="new-password"
            {...fieldAria('su-password', errors.password?.message, 'hint')}
            {...register('password')}
          />
        </Field>
        <div className="flex flex-col gap-1.5">
          <div className="flex items-start gap-3">
            <Controller
              control={control}
              name="acceptTerms"
              render={({ field }) => (
                <Checkbox
                  id="su-terms"
                  checked={field.value === true}
                  onCheckedChange={(checked) => field.onChange(checked === true ? true : undefined)}
                  aria-invalid={errors.acceptTerms ? true : undefined}
                  aria-describedby={errors.acceptTerms ? 'su-terms-error' : undefined}
                  className="mt-1.5"
                />
              )}
            />
            <Label htmlFor="su-terms" className="font-normal">
              I agree to the{' '}
              <Link href="/legal/terms" className="text-accent underline underline-offset-4">
                terms
              </Link>{' '}
              and the{' '}
              <Link href="/legal/privacy" className="text-accent underline underline-offset-4">
                privacy policy
              </Link>
              .
            </Label>
          </div>
          {errors.acceptTerms ? (
            <p id="su-terms-error" role="alert" className="text-sm text-danger">
              {errors.acceptTerms.message}
            </p>
          ) : null}
        </div>
        <SubmitButton isLoading={isLoading} loadingLabel="Creating account">
          Create account
        </SubmitButton>
        <p className="text-center text-sm text-ink-muted">
          Already have an account?{' '}
          <Link href="/login" className="text-accent underline underline-offset-4">
            Log in
          </Link>
        </p>
      </form>
    </>
  );
}

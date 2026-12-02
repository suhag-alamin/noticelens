'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { resetPasswordSchema } from '@noticelens/shared';
import { PASSWORD_HINT } from '@/components/auth/auth-parts';
import { Button } from '@/components/ui/button';
import { Field, fieldAria } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { authApi } from '@/lib/api/auth';
import { describeAuthError } from '@/lib/api/auth-errors';
import { SessionsCard } from './sessions-card';
import { SettingsCard } from './settings-screen';
import { TwoFactorCard } from './two-factor-card';

const changePasswordSchema = z.intersection(
  z.object({ current: z.string().min(1, 'Enter your current password.') }),
  resetPasswordSchema,
);
type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

function PasswordCard() {
  const { toast } = useToast();
  const [error, setError] = React.useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordInput>({ resolver: zodResolver(changePasswordSchema) });

  const onSubmit = async (values: ChangePasswordInput) => {
    setError(null);
    try {
      await authApi.changePassword({
        currentPassword: values.current,
        newPassword: values.password,
      });
      reset();
      toast({
        title: 'Password changed',
        description: 'Other sessions were signed out.',
        tone: 'success',
      });
    } catch (cause) {
      setError(describeAuthError(cause));
    }
  };

  return (
    <SettingsCard title="Password">
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex max-w-md flex-col gap-4">
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
        <Field id="sec-current" label="Current password" error={errors.current?.message}>
          <Input
            type="password"
            autoComplete="current-password"
            {...fieldAria('sec-current', errors.current?.message)}
            {...register('current')}
          />
        </Field>
        <Field
          id="sec-new"
          label="New password"
          error={errors.password?.message}
          hint={PASSWORD_HINT}
        >
          <Input
            type="password"
            autoComplete="new-password"
            {...fieldAria('sec-new', errors.password?.message, 'hint')}
            {...register('password')}
          />
        </Field>
        <Field id="sec-confirm" label="Repeat new password" error={errors.confirm?.message}>
          <Input
            type="password"
            autoComplete="new-password"
            {...fieldAria('sec-confirm', errors.confirm?.message)}
            {...register('confirm')}
          />
        </Field>
        <Button type="submit" className="self-start" disabled={isSubmitting}>
          {isSubmitting ? 'Saving' : 'Change password'}
        </Button>
      </form>
    </SettingsCard>
  );
}

export function SecuritySettings({ requireTwoFactor = false }: { requireTwoFactor?: boolean }) {
  return (
    <div className="flex flex-col gap-4">
      {requireTwoFactor ? (
        <p role="status" className="rounded-lg border border-border bg-surface-raised p-3 text-sm">
          Platform admins must turn on two-factor authentication before opening admin pages.
        </p>
      ) : null}
      <PasswordCard />
      <TwoFactorCard />
      <SessionsCard />
    </div>
  );
}

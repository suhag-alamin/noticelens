'use client';

import * as React from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { resetPasswordSchema } from '@tenderlens/shared';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Field, fieldAria } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { formatRelative } from '@/lib/format';
import { SESSIONS } from '@/lib/mock/workspace';
import { SettingsCard } from './settings-screen';

const changePasswordSchema = z.intersection(
  z.object({ current: z.string().min(1, 'Enter your current password.') }),
  resetPasswordSchema,
);
type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export function SecuritySettings() {
  const { toast } = useToast();
  const [sessions, setSessions] = React.useState(SESSIONS);
  const [is2faOn, setIs2faOn] = React.useState(false);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordInput>({ resolver: zodResolver(changePasswordSchema) });

  const onSubmit = async () => {
    await new Promise((resolve) => window.setTimeout(resolve, 500));
    reset();
    toast({
      title: 'Password changed',
      description: 'Other sessions were signed out.',
      tone: 'success',
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <SettingsCard title="Password">
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex max-w-md flex-col gap-4">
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
            hint="At least 10 characters with a letter and a number."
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
      <SettingsCard
        title="Two-factor authentication"
        description="Use an authenticator app for a second sign-in step."
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-base">
            Status:{' '}
            <Badge variant={is2faOn ? 'success' : 'warning'}>{is2faOn ? 'On' : 'Off'}</Badge>
          </p>
          {is2faOn ? (
            <Button variant="secondary" onClick={() => setIs2faOn(false)}>
              Turn off
            </Button>
          ) : (
            <Link
              href="/2fa"
              onClick={() => setIs2faOn(true)}
              className={buttonVariants({ variant: 'primary' })}
            >
              Set up
            </Link>
          )}
        </div>
      </SettingsCard>
      <SettingsCard title="Active sessions">
        <ul className="flex flex-col divide-y divide-border">
          {sessions.map((session) => (
            <li key={session.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <p className="text-base">
                  {session.device}{' '}
                  {session.isCurrent ? <Badge variant="accent">This device</Badge> : null}
                </p>
                <p className="text-sm text-ink-muted">
                  {session.location}, {formatRelative(session.lastActiveAt)}
                </p>
              </div>
              {session.isCurrent ? null : (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    setSessions((current) => current.filter((entry) => entry.id !== session.id))
                  }
                >
                  Revoke<span className="sr-only"> {session.device}</span>
                </Button>
              )}
            </li>
          ))}
        </ul>
        <Button
          variant="danger"
          className="mt-4"
          onClick={() => setSessions((current) => current.filter((entry) => entry.isCurrent))}
        >
          Sign out everywhere else
        </Button>
      </SettingsCard>
    </div>
  );
}

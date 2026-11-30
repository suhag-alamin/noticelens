'use client';

import * as React from 'react';
import { MailCheck } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { forgotPasswordSchema, type ForgotPasswordInput } from '@tenderlens/shared';
import { Button } from '@/components/ui/button';
import { Field, fieldAria } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { authApi } from '@/lib/api/auth';
import type { ScreenState } from '@/lib/force-state';
import { AuthHeading } from './auth-shell';
import { FormError, useForcedFormState } from './auth-parts';

const RESEND_SECONDS = 30;

export function VerifyEmailCard({
  forced,
  email,
}: {
  forced: ScreenState | null;
  email?: string | undefined;
}) {
  const { toast } = useToast();
  const { error, requestId, fail, clear } = useForcedFormState(forced);
  const [isSending, setIsSending] = React.useState(false);
  const [seconds, setSeconds] = React.useState(0);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: email ?? '' },
  });

  React.useEffect(() => {
    if (seconds <= 0) return;
    const timer = window.setTimeout(() => setSeconds((current) => current - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [seconds]);

  const resend = async (values: ForgotPasswordInput) => {
    clear();
    setIsSending(true);
    try {
      await authApi.resendVerification(values.email);
      setSeconds(RESEND_SECONDS);
      toast({ title: 'Verification email sent', tone: 'success' });
    } catch (cause) {
      fail(cause);
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <MailCheck className="size-8 text-accent" aria-hidden />
      <AuthHeading
        title="Verify your email"
        description="We sent a link to your inbox. Open it to activate your account. It is valid for 24 hours."
      />
      {error ? <FormError message={error} requestId={requestId} /> : null}
      <form onSubmit={handleSubmit(resend)} noValidate className="flex flex-col gap-4">
        <Field id="ve-email" label="Email" error={errors.email?.message}>
          <Input
            type="email"
            autoComplete="email"
            {...fieldAria('ve-email', errors.email?.message)}
            {...register('email')}
          />
        </Field>
        <Button
          type="submit"
          variant="secondary"
          size="lg"
          disabled={isSending || forced === 'loading' || seconds > 0}
        >
          {isSending || forced === 'loading'
            ? 'Sending'
            : seconds > 0
              ? `Resend available in ${seconds}s`
              : 'Resend email'}
        </Button>
      </form>
      <p className="text-sm text-ink-muted">
        Check your spam folder if you cannot find it. Wrong address? Sign up again with the right
        one.
      </p>
    </div>
  );
}

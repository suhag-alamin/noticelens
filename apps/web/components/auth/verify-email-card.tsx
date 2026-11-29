'use client';

import * as React from 'react';
import { MailCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import type { ScreenState } from '@/lib/force-state';
import { AuthHeading } from './auth-shell';
import { FormError, wait } from './auth-parts';

const RESEND_SECONDS = 30;

export function VerifyEmailCard({ forced }: { forced: ScreenState | null }) {
  const { toast } = useToast();
  const [isSending, setIsSending] = React.useState(false);
  const [seconds, setSeconds] = React.useState(0);

  React.useEffect(() => {
    if (seconds <= 0) return;
    const timer = window.setTimeout(() => setSeconds((current) => current - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [seconds]);

  const resend = async () => {
    setIsSending(true);
    await wait(600);
    setIsSending(false);
    setSeconds(RESEND_SECONDS);
    toast({ title: 'Verification email sent', tone: 'success' });
  };

  return (
    <div className="flex flex-col gap-4">
      <MailCheck className="size-8 text-accent" aria-hidden />
      <AuthHeading
        title="Verify your email"
        description="We sent a link to your inbox. Open it to activate your account. It is valid for 24 hours."
      />
      {forced === 'error' ? (
        <FormError message="The link has expired. Request a new one below." />
      ) : null}
      <Button
        variant="secondary"
        size="lg"
        onClick={resend}
        disabled={isSending || forced === 'loading' || seconds > 0}
      >
        {isSending || forced === 'loading'
          ? 'Sending'
          : seconds > 0
            ? `Resend available in ${seconds}s`
            : 'Resend email'}
      </Button>
      <p className="text-sm text-ink-muted">
        Check your spam folder if you cannot find it. Wrong address? Sign up again with the right
        one.
      </p>
    </div>
  );
}

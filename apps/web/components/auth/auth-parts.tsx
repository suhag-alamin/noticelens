'use client';

import * as React from 'react';
import { Eye, EyeOff, Loader2, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ApiClientError } from '@/lib/api/client';
import { describeAuthError } from '@/lib/api/auth-errors';
import type { ScreenState } from '@/lib/force-state';

export const MOCK_REQUEST_ID = 'req_7f3a91c2e4b8';
export const MOCK_DELAY_MS = 900;

export function wait(ms: number = MOCK_DELAY_MS): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export const PASSWORD_HINT = 'At least 10 characters. A passphrase works well.';

export function FormError({
  message,
  requestId,
}: {
  message: string;
  requestId?: string | undefined;
}) {
  return (
    <div
      role="alert"
      className="flex gap-3 rounded-lg border border-danger/40 bg-surface-raised p-3 text-sm"
    >
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
      <div>
        <p className="font-medium text-ink">{message}</p>
        {requestId ? (
          <p className="font-mono text-xs text-ink-muted">Request ID: {requestId}</p>
        ) : null}
      </div>
    </div>
  );
}

export function SubmitButton({
  isLoading,
  children,
  loadingLabel,
}: {
  isLoading: boolean;
  children: React.ReactNode;
  loadingLabel: string;
}) {
  return (
    <Button type="submit" size="lg" disabled={isLoading} aria-busy={isLoading} className="w-full">
      {isLoading ? (
        <>
          <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden /> {loadingLabel}
        </>
      ) : (
        children
      )}
    </Button>
  );
}

export const PasswordInput = React.forwardRef<HTMLInputElement, React.ComponentProps<'input'>>(
  function PasswordInput(props, ref) {
    const [isShown, setIsShown] = React.useState(false);
    return (
      <div className="relative">
        <Input ref={ref} type={isShown ? 'text' : 'password'} className="pr-12" {...props} />
        <button
          type="button"
          aria-label={isShown ? 'Hide password' : 'Show password'}
          aria-pressed={isShown}
          onClick={() => setIsShown((current) => !current)}
          className="absolute top-0 right-0 inline-flex size-11 items-center justify-center rounded text-ink-muted hover:text-ink"
        >
          {isShown ? (
            <EyeOff className="size-4" aria-hidden />
          ) : (
            <Eye className="size-4" aria-hidden />
          )}
        </button>
      </div>
    );
  },
);

export function useForcedFormState(forced: ScreenState | null) {
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [requestId, setRequestId] = React.useState<string | undefined>(undefined);
  const fail = React.useCallback((cause: unknown) => {
    setError(describeAuthError(cause));
    setRequestId(cause instanceof ApiClientError ? cause.requestId : undefined);
  }, []);
  const clear = React.useCallback(() => {
    setError(null);
    setRequestId(undefined);
  }, []);
  const isForcedError = forced === 'error' && error === null;
  return {
    isLoading: isSubmitting || forced === 'loading',
    error:
      error ??
      (isForcedError ? 'We could not complete that request. Try again in a moment.' : null),
    requestId: error === null && isForcedError ? MOCK_REQUEST_ID : requestId,
    setIsSubmitting,
    setError,
    fail,
    clear,
  };
}

'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { authApi, type SessionSummary } from '@/lib/api/auth';
import { describeAuthError } from '@/lib/api/auth-errors';
import { SettingsCard } from './settings-screen';

const startedFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' });

export function SessionsCard() {
  const router = useRouter();
  const [sessions, setSessions] = React.useState<SessionSummary[] | null>(null);
  const [currentToken, setCurrentToken] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    try {
      const [list, token] = await Promise.all([
        authApi.listSessions(),
        authApi.currentSessionToken(),
      ]);
      setSessions(list);
      setCurrentToken(token);
    } catch (cause) {
      setError(describeAuthError(cause));
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const revoke = async (token: string) => {
    setError(null);
    try {
      await authApi.revokeSession(token);
      await load();
    } catch (cause) {
      setError(describeAuthError(cause));
    }
  };

  const signOutEverywhere = async () => {
    setError(null);
    try {
      await authApi.signOutEverywhere();
      router.push('/login');
      router.refresh();
    } catch (cause) {
      setError(describeAuthError(cause));
    }
  };

  return (
    <SettingsCard title="Active sessions">
      {error ? (
        <p role="alert" className="mb-3 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {sessions === null ? (
        <p className="text-sm text-ink-muted">Loading sessions</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {sessions.map((session) => {
            const isCurrent = session.token === currentToken;
            return (
              <li
                key={session.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div>
                  <p className="text-base">
                    {session.userAgent || 'Unknown device'}{' '}
                    {isCurrent ? <Badge variant="accent">This device</Badge> : null}
                  </p>
                  <p className="text-sm text-ink-muted">
                    {session.ipAddress || 'Unknown address'}, signed in{' '}
                    {startedFormat.format(new Date(session.createdAt))}
                  </p>
                </div>
                {isCurrent ? null : (
                  <Button variant="secondary" size="sm" onClick={() => void revoke(session.token)}>
                    Revoke<span className="sr-only"> session from {session.ipAddress}</span>
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Button variant="danger" className="mt-4" onClick={() => void signOutEverywhere()}>
        Sign out everywhere
      </Button>
    </SettingsCard>
  );
}

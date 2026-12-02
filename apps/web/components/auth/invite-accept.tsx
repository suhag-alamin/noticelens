'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { InvitePreviewDto } from '@noticelens/shared';
import { Button, buttonVariants } from '@/components/ui/button';
import { describeWorkspaceError } from '@/lib/api/workspace-errors';
import { workspacesApi } from '@/lib/api/workspaces';
import { selectWorkspace } from '@/lib/workspace/actions';
import { AuthHeading } from './auth-shell';
import { FormError } from './auth-parts';

type Viewer = { status: 'signed-out' } | { status: 'signed-in'; email: string };

export function InviteInvalid() {
  return (
    <>
      <AuthHeading
        title="This invitation is no longer valid"
        description="It may have expired, been revoked or been used already. Ask the workspace admin to send a new one."
      />
      <Link
        href="/login"
        className={buttonVariants({ variant: 'secondary', size: 'lg' }) + ' mt-4 w-full'}
      >
        Go to log in
      </Link>
    </>
  );
}

function heading(preview: InvitePreviewDto) {
  return (
    <AuthHeading
      title={`Join ${preview.workspaceName}`}
      description={`${preview.inviterName} invited you as ${preview.role === 'admin' ? 'an' : 'a'} ${preview.role}.`}
    />
  );
}

export function InviteAccept({
  token,
  preview,
  viewer,
}: {
  token: string;
  preview: InvitePreviewDto;
  viewer: Viewer;
}) {
  const router = useRouter();
  const [error, setError] = React.useState<string | undefined>();
  const [isAccepting, setIsAccepting] = React.useState(false);
  const returnTo = encodeURIComponent(`/invite/${token}`);

  if (viewer.status === 'signed-out') {
    return (
      <>
        {heading(preview)}
        <p className="mb-4 text-sm text-ink-muted">
          This invitation is for <strong className="text-ink">{preview.email}</strong>. Log in or
          create an account with that email address to accept it.
        </p>
        <div className="flex flex-col gap-3">
          <Link
            href={`/login?returnTo=${returnTo}`}
            className={buttonVariants({ size: 'lg' }) + ' w-full'}
          >
            Log in to accept
          </Link>
          <Link
            href="/signup"
            className={buttonVariants({ variant: 'secondary', size: 'lg' }) + ' w-full'}
          >
            Create an account
          </Link>
        </div>
      </>
    );
  }

  if (viewer.email.toLowerCase() !== preview.email.toLowerCase()) {
    return (
      <>
        {heading(preview)}
        <FormError
          message={`This invitation was sent to ${preview.email}, but you are signed in as ${viewer.email}. Log in with the invited address to accept it.`}
        />
        <Link
          href={`/login?returnTo=${returnTo}`}
          className={buttonVariants({ variant: 'secondary', size: 'lg' }) + ' mt-4 w-full'}
        >
          Switch account
        </Link>
      </>
    );
  }

  const accept = async () => {
    setError(undefined);
    setIsAccepting(true);
    try {
      const workspace = await workspacesApi.acceptInvite(token);
      await selectWorkspace(workspace.id).catch(() => undefined);
      router.push('/app');
      router.refresh();
    } catch (cause) {
      setError(describeWorkspaceError(cause));
      setIsAccepting(false);
    }
  };

  return (
    <>
      {heading(preview)}
      {error ? <FormError message={error} /> : null}
      <Button size="lg" className="mt-4 w-full" disabled={isAccepting} onClick={() => void accept()}>
        {isAccepting ? 'Joining' : `Join ${preview.workspaceName}`}
      </Button>
    </>
  );
}

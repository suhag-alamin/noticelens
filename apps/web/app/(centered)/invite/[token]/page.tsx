import type { Metadata } from 'next';
import { headers } from 'next/headers';
import type { InvitePreviewDto } from '@tenderlens/shared';
import { InviteForm } from '@/components/auth/recovery-forms';
import { InviteAccept, InviteInvalid } from '@/components/auth/invite-accept';
import { fetchOptionalSession } from '@/lib/auth/server-session';
import { resolveScreenState, type StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'Accept invitation', robots: { index: false } };

const API_URL = process.env['API_URL'] ?? 'http://localhost:4000';
const PREVIEW_TIMEOUT_MS = 5_000;
const RATE_LIMITED_STATUS = 429;
const MIN_CLIENT_ERROR = 400;
const MIN_SERVER_ERROR = 500;

function isInvalidInviteStatus(status: number): boolean {
  return status >= MIN_CLIENT_ERROR && status < MIN_SERVER_ERROR && status !== RATE_LIMITED_STATUS;
}

async function fetchPreview(token: string): Promise<InvitePreviewDto | null> {
  try {
    const forwarded = (await headers()).get('x-forwarded-for');
    const response = await fetch(`${API_URL}/api/v1/invites/${encodeURIComponent(token)}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(PREVIEW_TIMEOUT_MS),
      ...(forwarded ? { headers: { 'x-forwarded-for': forwarded } } : {}),
    });
    if (response.ok) return (await response.json()) as InvitePreviewDto;
    if (isInvalidInviteStatus(response.status)) return null;
  } catch {
    throw new Error('The invitation could not be checked. Try again in a moment.');
  }
  throw new Error('The invitation could not be checked. Try again in a moment.');
}

export default async function InvitePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<StateSearchParams>;
}) {
  const { token } = await params;
  const forced = resolveScreenState(await searchParams);
  if (forced) return <InviteForm token={token} forced={forced} />;

  const preview = await fetchPreview(token);
  if (!preview) return <InviteInvalid />;

  const session = await fetchOptionalSession();
  const viewer =
    session.status === 'ok'
      ? ({ status: 'signed-in', email: session.user.email } as const)
      : ({ status: 'signed-out' } as const);
  return <InviteAccept token={token} preview={preview} viewer={viewer} />;
}

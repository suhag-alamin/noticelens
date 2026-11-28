import type { Metadata } from 'next';
import { InviteForm } from '@/components/auth/recovery-forms';
import { resolveScreenState, type StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'Accept invitation' };

export default async function InvitePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<StateSearchParams>;
}) {
  const { token } = await params;
  return <InviteForm token={token} forced={resolveScreenState(await searchParams)} />;
}

import type { Metadata } from 'next';
import { VerifyEmailCard } from '@/components/auth/verify-email-card';
import { resolveScreenState, type StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'Verify your email' };

interface VerifySearchParams extends StateSearchParams {
  email?: string | string[] | undefined;
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<VerifySearchParams>;
}) {
  const params = await searchParams;
  const email = Array.isArray(params.email) ? params.email[0] : params.email;
  return <VerifyEmailCard forced={resolveScreenState(params)} email={email} />;
}

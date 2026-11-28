import type { Metadata } from 'next';
import { VerifyEmailCard } from '@/components/auth/verify-email-card';
import { resolveScreenState, type StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'Verify your email' };

export default async function Page({ searchParams }: { searchParams: Promise<StateSearchParams> }) {
  return <VerifyEmailCard forced={resolveScreenState(await searchParams)} />;
}

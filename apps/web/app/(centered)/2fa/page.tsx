import type { Metadata } from 'next';
import { TwoFactorForm } from '@/components/auth/recovery-forms';
import { resolveScreenState, type StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'Two-factor authentication' };

export default async function Page({ searchParams }: { searchParams: Promise<StateSearchParams> }) {
  return <TwoFactorForm forced={resolveScreenState(await searchParams)} />;
}

import type { Metadata } from 'next';
import { ResetPasswordForm } from '@/components/auth/recovery-forms';
import { resolveScreenState, type StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'Reset password' };

export default async function Page({ searchParams }: { searchParams: Promise<StateSearchParams> }) {
  return <ResetPasswordForm forced={resolveScreenState(await searchParams)} />;
}

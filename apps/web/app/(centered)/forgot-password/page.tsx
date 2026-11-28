import type { Metadata } from 'next';
import { ForgotPasswordForm } from '@/components/auth/recovery-forms';
import { resolveScreenState, type StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'Forgot password' };

export default async function Page({ searchParams }: { searchParams: Promise<StateSearchParams> }) {
  return <ForgotPasswordForm forced={resolveScreenState(await searchParams)} />;
}

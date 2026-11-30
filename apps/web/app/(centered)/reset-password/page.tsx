import type { Metadata } from 'next';
import { ResetPasswordForm } from '@/components/auth/recovery-forms';
import { resolveScreenState, type StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'Reset password' };

interface ResetSearchParams extends StateSearchParams {
  token?: string | string[] | undefined;
}

export default async function Page({ searchParams }: { searchParams: Promise<ResetSearchParams> }) {
  const params = await searchParams;
  const token = Array.isArray(params.token) ? params.token[0] : params.token;
  return <ResetPasswordForm forced={resolveScreenState(params)} token={token} />;
}

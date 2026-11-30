import type { Metadata } from 'next';
import { LoginForm } from '@/components/auth/login-form';
import { resolveScreenState, type StateSearchParams } from '@/lib/force-state';
import { safeReturnTo } from '@/lib/auth/return-to';

export const metadata: Metadata = { title: 'Log in' };

interface LoginSearchParams extends StateSearchParams {
  returnTo?: string | string[] | undefined;
  verified?: string | undefined;
  reset?: string | undefined;
}

function noticeFor(params: LoginSearchParams): string | undefined {
  if (params.verified === '1') return 'Email verified. Log in to continue.';
  if (params.reset === '1') return 'Password updated. Log in with your new password.';
  return undefined;
}

export default async function Page({ searchParams }: { searchParams: Promise<LoginSearchParams> }) {
  const params = await searchParams;
  const returnTo = safeReturnTo(
    Array.isArray(params.returnTo) ? params.returnTo[0] : params.returnTo,
  );
  return (
    <LoginForm forced={resolveScreenState(params)} returnTo={returnTo} notice={noticeFor(params)} />
  );
}

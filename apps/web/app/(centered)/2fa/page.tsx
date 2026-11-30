import type { Metadata } from 'next';
import { TwoFactorForm } from '@/components/auth/recovery-forms';
import { resolveScreenState, type StateSearchParams } from '@/lib/force-state';
import { safeReturnTo } from '@/lib/auth/return-to';

export const metadata: Metadata = { title: 'Two-factor authentication' };

interface TwoFactorSearchParams extends StateSearchParams {
  returnTo?: string | string[] | undefined;
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<TwoFactorSearchParams>;
}) {
  const params = await searchParams;
  const returnTo = safeReturnTo(
    Array.isArray(params.returnTo) ? params.returnTo[0] : params.returnTo,
  );
  return <TwoFactorForm forced={resolveScreenState(params)} returnTo={returnTo} />;
}

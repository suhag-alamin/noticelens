import type { Metadata } from 'next';
import { LoginForm } from '@/components/auth/login-form';
import { resolveScreenState, type StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'Log in' };

export default async function Page({ searchParams }: { searchParams: Promise<StateSearchParams> }) {
  return <LoginForm forced={resolveScreenState(await searchParams)} />;
}

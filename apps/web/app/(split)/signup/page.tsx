import type { Metadata } from 'next';
import { SignupForm } from '@/components/auth/signup-form';
import { resolveScreenState, type StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'Sign up' };

export default async function Page({ searchParams }: { searchParams: Promise<StateSearchParams> }) {
  return <SignupForm forced={resolveScreenState(await searchParams)} />;
}

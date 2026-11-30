import type { Metadata } from 'next';
import { AppShell } from '@/components/app/shell/app-shell';
import { AppStoreProvider } from '@/components/app/app-store';
import { SessionKeepAlive } from '@/components/auth/session-keep-alive';
import { requireUser } from '@/lib/auth/server-session';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireUser();
  return (
    <AppStoreProvider>
      <SessionKeepAlive />
      <AppShell>{children}</AppShell>
    </AppStoreProvider>
  );
}

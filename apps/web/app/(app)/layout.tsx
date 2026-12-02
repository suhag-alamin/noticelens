import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { AppShell } from '@/components/app/shell/app-shell';
import { AppStoreProvider } from '@/components/app/app-store';
import { WorkspaceProvider } from '@/components/app/workspace-context';
import { SessionKeepAlive } from '@/components/auth/session-keep-alive';
import { requireSession } from '@/lib/auth/server-session';
import { WORKSPACE_COOKIE, pickCurrentMembership } from '@/lib/workspace/current';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, memberships } = await requireSession();
  const current = pickCurrentMembership(memberships, (await cookies()).get(WORKSPACE_COOKIE)?.value);
  if (!current) redirect('/onboarding');
  return (
    <WorkspaceProvider value={{ user, current, memberships }}>
      <AppStoreProvider>
        <SessionKeepAlive />
        <AppShell>{children}</AppShell>
      </AppStoreProvider>
    </WorkspaceProvider>
  );
}

import type { Metadata } from 'next';
import { AppShell } from '@/components/app/shell/app-shell';
import { AppStoreProvider } from '@/components/app/app-store';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppStoreProvider>
      <AppShell>{children}</AppShell>
    </AppStoreProvider>
  );
}

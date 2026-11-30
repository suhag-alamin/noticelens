import type { Metadata } from 'next';
import { AdminShell } from '@/components/app/shell/admin-shell';
import { requirePlatformAdmin } from '@/lib/auth/server-session';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requirePlatformAdmin();
  return <AdminShell>{children}</AdminShell>;
}

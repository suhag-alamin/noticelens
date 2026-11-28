import type { Metadata } from 'next';
import { AdminShell } from '@/components/app/shell/admin-shell';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}

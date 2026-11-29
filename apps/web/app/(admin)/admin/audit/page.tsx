import type { Metadata } from 'next';
import { AdminScreen } from '@/components/admin/admin-screen';
import { AuditView } from '@/components/admin/audit-view';
import type { StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'Admin: audit log' };

export default function Page({ searchParams }: { searchParams: Promise<StateSearchParams> }) {
  return (
    <AdminScreen
      searchParams={searchParams}
      title="Audit log"
      description="Who did what, and from where."
      empty={{ title: 'No audit entries', description: 'Nothing matches these filters.' }}
    >
      <AuditView />
    </AdminScreen>
  );
}

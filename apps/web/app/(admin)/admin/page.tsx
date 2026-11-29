import type { Metadata } from 'next';
import { AdminScreen } from '@/components/admin/admin-screen';
import { OverviewView } from '@/components/admin/overview-view';
import type { StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'Admin: overview' };

export default function Page({ searchParams }: { searchParams: Promise<StateSearchParams> }) {
  return (
    <AdminScreen
      searchParams={searchParams}
      title="Admin overview"
      description="Platform health at a glance."
      empty={{ title: 'No data yet', description: 'Metrics appear after the first ingestion run.' }}
    >
      <OverviewView />
    </AdminScreen>
  );
}

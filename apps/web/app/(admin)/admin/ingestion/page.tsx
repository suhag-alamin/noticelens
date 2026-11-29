import type { Metadata } from 'next';
import { AdminScreen } from '@/components/admin/admin-screen';
import { IngestionView } from '@/components/admin/ingestion-view';
import type { StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'Admin: ingestion' };

export default function Page({ searchParams }: { searchParams: Promise<StateSearchParams> }) {
  return (
    <AdminScreen
      searchParams={searchParams}
      title="Ingestion"
      description="Hourly runs, failed items and backfill."
      empty={{
        title: 'No runs yet',
        description: 'The first ingestion run starts within the hour.',
      }}
    >
      <IngestionView />
    </AdminScreen>
  );
}

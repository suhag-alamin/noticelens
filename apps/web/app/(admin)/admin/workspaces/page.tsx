import type { Metadata } from 'next';
import { AdminScreen } from '@/components/admin/admin-screen';
import { WorkspacesView } from '@/components/admin/workspaces-view';
import type { StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'Admin: workspaces' };

export default function Page({ searchParams }: { searchParams: Promise<StateSearchParams> }) {
  return (
    <AdminScreen
      searchParams={searchParams}
      title="Workspaces"
      description="Plans, members and AI usage per workspace."
      empty={{ title: 'No workspaces found', description: 'Try a different search.' }}
    >
      <WorkspacesView />
    </AdminScreen>
  );
}

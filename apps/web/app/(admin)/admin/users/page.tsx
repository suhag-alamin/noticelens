import type { Metadata } from 'next';
import { AdminScreen } from '@/components/admin/admin-screen';
import { UsersView } from '@/components/admin/users-view';
import type { StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'Admin: users' };

export default function Page({ searchParams }: { searchParams: Promise<StateSearchParams> }) {
  return (
    <AdminScreen
      searchParams={searchParams}
      title="Users"
      description="Search accounts, disable access."
      empty={{ title: 'No users found', description: 'Try a different search.' }}
    >
      <UsersView />
    </AdminScreen>
  );
}

import type { Metadata } from 'next';
import { SettingsScreen } from '@/components/app/settings/settings-screen';
import { MembersSettings } from '@/components/app/settings/members-settings';
import type { StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'Members settings' };

export default function Page({ searchParams }: { searchParams: Promise<StateSearchParams> }) {
  return (
    <SettingsScreen
      searchParams={searchParams}
      empty={{
        title: 'No teammates yet',
        description: 'Invite colleagues to share profiles, pipeline and notes.',
      }}
    >
      <MembersSettings />
    </SettingsScreen>
  );
}

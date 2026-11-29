import type { Metadata } from 'next';
import { SettingsScreen } from '@/components/app/settings/settings-screen';
import { DataSettings } from '@/components/app/settings/data-settings';
import type { StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'Data settings' };

export default function Page({ searchParams }: { searchParams: Promise<StateSearchParams> }) {
  return (
    <SettingsScreen
      searchParams={searchParams}
      empty={{ title: 'No data tools', description: 'Data tools are not available yet.' }}
    >
      <DataSettings />
    </SettingsScreen>
  );
}

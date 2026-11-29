import type { Metadata } from 'next';
import { SettingsScreen } from '@/components/app/settings/settings-screen';
import { GeneralSettings } from '@/components/app/settings/general-settings';
import type { StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'General settings' };

export default function Page({ searchParams }: { searchParams: Promise<StateSearchParams> }) {
  return (
    <SettingsScreen
      searchParams={searchParams}
      empty={{ title: 'Nothing to show', description: 'Workspace settings are not available yet.' }}
    >
      <GeneralSettings />
    </SettingsScreen>
  );
}

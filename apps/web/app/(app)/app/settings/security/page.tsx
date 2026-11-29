import type { Metadata } from 'next';
import { SettingsScreen } from '@/components/app/settings/settings-screen';
import { SecuritySettings } from '@/components/app/settings/security-settings';
import type { StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'Security settings' };

export default function Page({ searchParams }: { searchParams: Promise<StateSearchParams> }) {
  return (
    <SettingsScreen
      searchParams={searchParams}
      empty={{
        title: 'No security settings',
        description: 'Security settings are not available yet.',
      }}
    >
      <SecuritySettings />
    </SettingsScreen>
  );
}

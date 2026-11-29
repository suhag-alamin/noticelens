import type { Metadata } from 'next';
import { SettingsScreen } from '@/components/app/settings/settings-screen';
import { NotificationsSettings } from '@/components/app/settings/notifications-settings';
import type { StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'Notification settings' };

export default function Page({ searchParams }: { searchParams: Promise<StateSearchParams> }) {
  return (
    <SettingsScreen
      searchParams={searchParams}
      empty={{
        title: 'No notification settings',
        description: 'Notification settings are not available yet.',
      }}
    >
      <NotificationsSettings />
    </SettingsScreen>
  );
}

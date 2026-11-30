import type { Metadata } from 'next';
import { SettingsScreen } from '@/components/app/settings/settings-screen';
import { SecuritySettings } from '@/components/app/settings/security-settings';
import type { StateSearchParams } from '@/lib/force-state';

interface SecuritySearchParams extends StateSearchParams {
  require2fa?: string | undefined;
}

export const metadata: Metadata = { title: 'Security settings' };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<SecuritySearchParams>;
}) {
  const params = await searchParams;
  return (
    <SettingsScreen
      searchParams={Promise.resolve(params)}
      empty={{
        title: 'No security settings',
        description: 'Security settings are not available yet.',
      }}
    >
      <SecuritySettings requireTwoFactor={params.require2fa === '1'} />
    </SettingsScreen>
  );
}

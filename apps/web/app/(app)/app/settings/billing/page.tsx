import type { Metadata } from 'next';
import { SettingsScreen } from '@/components/app/settings/settings-screen';
import { BillingSettings } from '@/components/app/settings/billing-settings';
import type { StateSearchParams } from '@/lib/force-state';

export const metadata: Metadata = { title: 'Billing settings' };

export default function Page({ searchParams }: { searchParams: Promise<StateSearchParams> }) {
  return (
    <SettingsScreen
      searchParams={searchParams}
      empty={{
        title: 'No billing details',
        description: 'Billing details appear after you pick a plan.',
      }}
    >
      <BillingSettings />
    </SettingsScreen>
  );
}

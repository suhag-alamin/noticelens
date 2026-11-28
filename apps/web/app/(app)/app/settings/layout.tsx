import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { SettingsNav } from '@/components/app/settings/settings-nav';

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div>
      <PageHeader title="Settings" description="Workspace, team, billing and security." />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <Suspense fallback={<div className="h-11" aria-hidden />}>
          <SettingsNav />
        </Suspense>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}

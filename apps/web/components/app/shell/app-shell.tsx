'use client';

import * as React from 'react';
import Link from 'next/link';
import { Logo } from '@/components/brand/logo';
import { APP_NAV, APP_SETTINGS_NAV } from '@/lib/nav';
import { CommandPalette } from './command-palette';
import { MobileNav } from './mobile-nav';
import { useLiveWorkspace } from '@/components/app/use-live-workspace';
import { NotificationsPopover } from './notifications-popover';
import { ProfileSelector } from './profile-selector';
import { SideNav } from './side-nav';
import { UserMenu } from './user-menu';
import { WorkspaceSwitcher } from './workspace-switcher';

export function AppShell({ children }: { children: React.ReactNode }) {
  useLiveWorkspace();
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh flex-col gap-4 border-r border-border bg-surface-raised p-3 lg:flex">
        <Link href="/app" aria-label="NoticeLens dashboard" className="w-fit rounded-sm px-1 pt-1">
          <Logo variant="lockup" size={28} />
        </Link>
        <WorkspaceSwitcher />
        <SideNav items={APP_NAV} label="Main" />
        <div className="mt-auto flex flex-col gap-3">
          <SideNav items={[APP_SETTINGS_NAV]} label="Account" />
          <UserMenu />
        </div>
      </aside>
      <div className="min-w-0">
        <div className="sticky top-0 z-30 flex items-center gap-2 border-b border-border bg-surface-raised px-4 py-2 sm:px-6">
          <Link
            href="/app"
            aria-label="NoticeLens dashboard"
            className="shrink-0 rounded-sm lg:hidden"
          >
            <Logo variant="mark" size={32} />
          </Link>
          <div className="min-w-0 flex-1 md:flex-none">
            <CommandPalette />
          </div>
          <div className="ml-auto flex items-center gap-2">
            <ProfileSelector className="hidden w-72 md:flex [&>span]:truncate" />
            <NotificationsPopover />
            <MobileNav />
          </div>
        </div>
        <main id="main" className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6">
          {children}
        </main>
      </div>
    </div>
  );
}

'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Logo } from '@/components/brand/logo';
import { Badge } from '@/components/ui/badge';
import { ADMIN_NAV } from '@/lib/nav';
import { MobileNav } from './mobile-nav';
import { SideNav } from './side-nav';

export function AdminShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh flex-col gap-4 border-r border-border bg-surface-raised p-3 lg:flex">
        <Link href="/admin" aria-label="NoticeLens admin" className="w-fit rounded-sm px-1 pt-1">
          <Logo variant="lockup" size={28} />
        </Link>
        <Badge variant="warning" className="w-fit">
          Platform admin
        </Badge>
        <SideNav items={ADMIN_NAV} label="Admin" />
        <Link
          href="/app"
          className="mt-auto flex h-11 items-center gap-2 rounded px-3 text-sm text-ink hover:bg-surface-sunken"
        >
          <ArrowLeft className="size-4" aria-hidden /> Back to app
        </Link>
      </aside>
      <div className="min-w-0">
        <div className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-border bg-surface-raised px-4 py-2 sm:px-6">
          <Link href="/admin" aria-label="NoticeLens admin" className="rounded-sm lg:hidden">
            <Logo variant="mark" size={32} />
          </Link>
          <p className="hidden text-sm text-ink-muted lg:block">
            Admin console. All actions are audited.
          </p>
          <MobileNav items={ADMIN_NAV} isAdmin />
        </div>
        <main id="main" className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6">
          {children}
        </main>
      </div>
    </div>
  );
}

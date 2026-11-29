'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { cn } from '@/lib/utils';

const ITEMS = [
  { href: '/app/settings/general', label: 'General' },
  { href: '/app/settings/members', label: 'Members' },
  { href: '/app/settings/billing', label: 'Billing' },
  { href: '/app/settings/notifications', label: 'Notifications' },
  { href: '/app/settings/security', label: 'Security' },
  { href: '/app/settings/data', label: 'Data' },
] as const;

export function SettingsNav() {
  const pathname = usePathname();
  const state = useSearchParams().get('state');
  return (
    <nav aria-label="Settings">
      <ul className="flex gap-1 overflow-x-auto lg:flex-col">
        {ITEMS.map((item) => {
          const isActive = pathname === item.href;
          return (
            <li key={item.href} className="shrink-0">
              <Link
                href={state ? `${item.href}?state=${state}` : item.href}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'flex h-11 items-center rounded px-3 text-base font-medium',
                  isActive ? 'bg-accent-soft text-accent' : 'text-ink hover:bg-surface-sunken',
                )}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

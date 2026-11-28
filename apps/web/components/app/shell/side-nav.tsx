'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { isNavActive, type NavItem } from '@/lib/nav';

interface SideNavProps {
  items: readonly NavItem[];
  label: string;
  onNavigate?: () => void;
}

export function SideNav({ items, label, onNavigate }: SideNavProps) {
  const pathname = usePathname();
  return (
    <nav aria-label={label}>
      <ul className="flex flex-col gap-1">
        {items.map((item) => {
          const isActive = isNavActive(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={isActive ? 'page' : undefined}
                {...(onNavigate ? { onClick: onNavigate } : {})}
                className={cn(
                  'flex h-11 items-center gap-3 rounded px-3 text-base font-medium',
                  isActive ? 'bg-accent-soft text-accent' : 'text-ink hover:bg-surface-sunken',
                )}
              >
                <item.icon className="size-4 shrink-0" aria-hidden />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

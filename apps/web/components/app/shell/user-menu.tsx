'use client';

import * as React from 'react';
import Link from 'next/link';
import { LogOut, Shield, ShieldCheck, UserCog } from 'lucide-react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { CURRENT_USER } from '@/lib/mock/pipeline';
import { WORKSPACES } from '@/lib/mock/workspace';

export function PlanBadge() {
  const plan = WORKSPACES[0]?.plan ?? 'free';
  return (
    <Link
      href="/app/settings/billing"
      className="rounded-pill bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent capitalize hover:bg-highlight hover:text-ink"
    >
      {plan} plan
    </Link>
  );
}

export function UserMenu() {
  return (
    <div className="flex items-center gap-3 border-t border-border pt-3">
      <DropdownMenu>
        <DropdownMenuTrigger
          className="flex min-w-0 flex-1 items-center gap-3 rounded p-1 text-left hover:bg-surface-sunken"
        >
          <Avatar aria-hidden>
            <AvatarFallback>{CURRENT_USER.initials}</AvatarFallback>
          </Avatar>
          <span className="min-w-0 truncate text-sm font-medium">{CURRENT_USER.name}</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" side="top" className="w-60">
          <DropdownMenuLabel>{CURRENT_USER.email}</DropdownMenuLabel>
          <DropdownMenuItem asChild>
            <Link href="/app/settings/general">
              <UserCog className="size-4" aria-hidden /> Settings
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/app/settings/security">
              <ShieldCheck className="size-4" aria-hidden /> Security
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/admin">
              <Shield className="size-4" aria-hidden /> Admin console
            </Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link href="/login">
              <LogOut className="size-4" aria-hidden /> Log out
            </Link>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <PlanBadge />
    </div>
  );
}

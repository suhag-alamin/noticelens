'use client';

import * as React from 'react';
import Link from 'next/link';
import { Check, ChevronsUpDown, Plus } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { WORKSPACES } from '@/lib/mock/workspace';

export function WorkspaceSwitcher() {
  const [activeId, setActiveId] = React.useState('w1');
  const active = WORKSPACES.find((workspace) => workspace.id === activeId) ?? WORKSPACES[0];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex h-11 w-full items-center justify-between gap-2 rounded border border-border-strong bg-surface-raised px-3 text-left text-sm font-semibold">
        <span className="truncate">
          <span className="sr-only">Workspace: </span>
          {active?.name}
        </span>
        <ChevronsUpDown className="size-4 shrink-0 text-ink-muted" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        <DropdownMenuLabel>Workspaces</DropdownMenuLabel>
        {WORKSPACES.map((workspace) => (
          <DropdownMenuItem key={workspace.id} onSelect={() => setActiveId(workspace.id)}>
            <span className="flex-1 truncate">{workspace.name}</span>
            <span className="text-xs text-ink-muted capitalize">{workspace.plan}</span>
            {workspace.id === activeId ? (
              <Check className="size-4 text-accent" aria-hidden />
            ) : null}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/onboarding">
            <Plus className="size-4" aria-hidden /> Create workspace
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Check, ChevronsUpDown, Plus } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useWorkspace } from '@/components/app/workspace-context';
import { selectWorkspace } from '@/lib/workspace/actions';
import { CreateWorkspaceDialog } from './create-workspace-dialog';

export function WorkspaceSwitcher() {
  const router = useRouter();
  const { current, memberships } = useWorkspace();
  const [isCreating, setIsCreating] = React.useState(false);

  const choose = async (workspaceId: string) => {
    if (workspaceId === current.workspaceId) return;
    await selectWorkspace(workspaceId);
    router.refresh();
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger className="flex h-11 w-full items-center justify-between gap-2 rounded border border-border-strong bg-surface-raised px-3 text-left text-sm font-semibold">
          <span className="truncate">
            <span className="sr-only">Workspace: </span>
            {current.workspace.name}
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-ink-muted" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-60">
          <DropdownMenuLabel>Workspaces</DropdownMenuLabel>
          {memberships.map((membership) => (
            <DropdownMenuItem
              key={membership.workspaceId}
              onSelect={() => void choose(membership.workspaceId)}
            >
              <span className="flex-1 truncate">{membership.workspace.name}</span>
              <span className="text-xs text-ink-muted capitalize">{membership.role}</span>
              {membership.workspaceId === current.workspaceId ? (
                <Check className="size-4 text-accent" aria-hidden />
              ) : null}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setIsCreating(true)}>
            <Plus className="size-4" aria-hidden /> Create workspace
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <CreateWorkspaceDialog open={isCreating} onOpenChange={setIsCreating} />
    </>
  );
}

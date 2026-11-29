'use client';

import * as React from 'react';
import { Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatDate, formatNumber } from '@/lib/format';
import { ADMIN_WORKSPACES } from '@/lib/mock/admin';

export function WorkspacesView() {
  const [query, setQuery] = React.useState('');
  const shown = ADMIN_WORKSPACES.filter((workspace) =>
    workspace.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="relative max-w-sm">
        <Search
          className="pointer-events-none absolute top-3.5 left-3 size-4 text-ink-muted"
          aria-hidden
        />
        <Input
          type="search"
          aria-label="Search workspaces"
          placeholder="Search workspace name"
          className="pl-9"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {shown.length === 0 ? (
        <EmptyState title="No workspaces found" description="Try a different search." />
      ) : (
        <Table aria-label="Workspaces">
          <TableHeader>
            <TableRow>
              <TableHead>Workspace</TableHead>
              <TableHead>Plan</TableHead>
              <TableHead className="text-right">Members</TableHead>
              <TableHead className="text-right">Profiles</TableHead>
              <TableHead className="text-right">AI calls (30 d)</TableHead>
              <TableHead>Created</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((workspace) => (
              <TableRow key={workspace.id}>
                <TableCell className="font-medium text-ink">{workspace.name}</TableCell>
                <TableCell>
                  <Badge
                    variant={workspace.plan === 'free' ? 'neutral' : 'accent'}
                    className="capitalize"
                  >
                    {workspace.plan}
                  </Badge>
                </TableCell>
                <TableCell className="text-right font-mono">{workspace.members}</TableCell>
                <TableCell className="text-right font-mono">{workspace.profiles}</TableCell>
                <TableCell className="text-right font-mono">
                  {formatNumber(workspace.aiCalls30d)}
                </TableCell>
                <TableCell>{formatDate(workspace.createdAt)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

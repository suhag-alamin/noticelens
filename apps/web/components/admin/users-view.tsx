'use client';

import * as React from 'react';
import { Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
import { useToast } from '@/components/ui/toast';
import { formatDate } from '@/lib/format';
import { ADMIN_USERS } from '@/lib/mock/admin';

export function UsersView() {
  const { toast } = useToast();
  const [users, setUsers] = React.useState(ADMIN_USERS);
  const [query, setQuery] = React.useState('');
  const shown = users.filter((user) =>
    `${user.name} ${user.email}`.toLowerCase().includes(query.trim().toLowerCase()),
  );

  const toggle = (id: string) => {
    const user = users.find((entry) => entry.id === id);
    if (!user) return;
    setUsers((current) =>
      current.map((entry) =>
        entry.id === id
          ? { ...entry, status: entry.status === 'active' ? 'disabled' : 'active' }
          : entry,
      ),
    );
    toast({
      title: user.status === 'active' ? 'User disabled' : 'User enabled',
      description: `${user.email}. This action is audited.`,
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="relative max-w-sm">
        <Search
          className="pointer-events-none absolute top-3.5 left-3 size-4 text-ink-muted"
          aria-hidden
        />
        <Input
          type="search"
          aria-label="Search users"
          placeholder="Search name or email"
          className="pl-9"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {shown.length === 0 ? (
        <EmptyState title="No users found" description="Try a different search." />
      ) : (
        <Table aria-label="Users">
          <TableHeader>
            <TableRow>
              <TableHead>User</TableHead>
              <TableHead className="text-right">Workspaces</TableHead>
              <TableHead>2FA</TableHead>
              <TableHead>Joined</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((user) => (
              <TableRow key={user.id}>
                <TableCell>
                  <span className="block font-medium text-ink">{user.name}</span>
                  <span className="block text-sm">{user.email}</span>
                </TableCell>
                <TableCell className="text-right font-mono">{user.workspaces}</TableCell>
                <TableCell>{user.has2fa ? 'On' : 'Off'}</TableCell>
                <TableCell>{formatDate(user.createdAt)}</TableCell>
                <TableCell>
                  <Badge
                    variant={user.status === 'active' ? 'success' : 'danger'}
                    className="capitalize"
                  >
                    {user.status}
                  </Badge>
                </TableCell>
                <TableCell>
                  <Button size="sm" variant="secondary" onClick={() => toggle(user.id)}>
                    {user.status === 'active' ? 'Disable' : 'Enable'}
                    <span className="sr-only"> {user.email}</span>
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

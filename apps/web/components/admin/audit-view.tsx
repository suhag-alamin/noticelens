'use client';

import * as React from 'react';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatDateTime } from '@/lib/format';
import { AUDIT_LOG } from '@/lib/mock/admin';

const ANY = 'any';
const ACTION_GROUPS = [
  'any',
  ...new Set(AUDIT_LOG.map((entry) => entry.action.split('.')[0] ?? '')),
];

export function AuditView() {
  const [actor, setActor] = React.useState('');
  const [group, setGroup] = React.useState(ANY);
  const shown = AUDIT_LOG.filter(
    (entry) =>
      entry.actor.toLowerCase().includes(actor.trim().toLowerCase()) &&
      (group === ANY || entry.action.startsWith(`${group}.`)),
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="audit-actor" className="text-sm font-medium">
            Actor
          </label>
          <Input
            id="audit-actor"
            type="search"
            placeholder="Email"
            className="w-64"
            value={actor}
            onChange={(event) => setActor(event.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <span id="audit-group" className="text-sm font-medium">
            Action type
          </span>
          <Select value={group} onValueChange={setGroup}>
            <SelectTrigger aria-labelledby="audit-group" className="w-48 capitalize">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ACTION_GROUPS.map((entry) => (
                <SelectItem key={entry} value={entry} className="capitalize">
                  {entry === ANY ? 'Any' : entry}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      {shown.length === 0 ? (
        <EmptyState title="No audit entries" description="Nothing matches these filters." />
      ) : (
        <Table aria-label="Audit log">
          <TableHeader>
            <TableRow>
              <TableHead>When</TableHead>
              <TableHead>Actor</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Target</TableHead>
              <TableHead>IP</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((entry) => (
              <TableRow key={entry.id}>
                <TableCell className="whitespace-nowrap">{formatDateTime(entry.at)}</TableCell>
                <TableCell className="text-ink">{entry.actor}</TableCell>
                <TableCell className="font-mono">{entry.action}</TableCell>
                <TableCell>{entry.target}</TableCell>
                <TableCell className="font-mono">{entry.ip}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

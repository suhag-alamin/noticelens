'use client';

import * as React from 'react';
import { UserPlus } from 'lucide-react';
import type { MemberDto, WorkspaceRole } from '@tenderlens/shared';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, fieldAria } from '@/components/ui/field';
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
import { useToast } from '@/components/ui/toast';
import { PlanLimitBanner } from '@/components/app/state/state-boundary';
import { formatRelative } from '@/lib/format';
import { MEMBERS } from '@/lib/mock/workspace';
import { forgotPasswordSchema } from '@tenderlens/shared';

const ROLES: readonly WorkspaceRole[] = ['admin', 'member', 'viewer'];
const SEAT_LIMIT = 3;

export function MembersSettings() {
  const { toast } = useToast();
  const [members, setMembers] = React.useState<readonly MemberDto[]>(MEMBERS);
  const [isOpen, setIsOpen] = React.useState(false);
  const [email, setEmail] = React.useState('');
  const [error, setError] = React.useState<string | undefined>();
  const activeSeats = members.filter((member) => member.status === 'active').length;
  const isFull = activeSeats >= SEAT_LIMIT;

  const invite = (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return;
    }
    setMembers((current) => [
      ...current,
      {
        id: `u${current.length + 10}`,
        name: parsed.data.email.split('@')[0] ?? 'Invitee',
        email: parsed.data.email,
        initials: parsed.data.email.slice(0, 2).toUpperCase(),
        role: 'member',
        status: 'invited',
        lastActiveAt: null,
      },
    ]);
    setEmail('');
    setError(undefined);
    setIsOpen(false);
    toast({ title: 'Invitation sent', description: parsed.data.email, tone: 'success' });
  };

  const setRole = (id: string, role: WorkspaceRole) =>
    setMembers((current) =>
      current.map((member) => (member.id === id ? { ...member, role } : member)),
    );

  return (
    <div className="flex flex-col gap-4">
      {isFull ? (
        <PlanLimitBanner
          message={`Your plan includes ${SEAT_LIMIT} seats and all are used. Upgrade to invite more people.`}
        />
      ) : null}
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">
          Members{' '}
          <span className="font-mono text-sm text-ink-muted">
            {activeSeats}/{SEAT_LIMIT} seats
          </span>
        </h2>
        <Button onClick={() => setIsOpen(true)} disabled={isFull}>
          <UserPlus aria-hidden /> Invite
        </Button>
      </div>
      <Table aria-label="Workspace members">
        <TableHeader>
          <TableRow>
            <TableHead>Member</TableHead>
            <TableHead>Role</TableHead>
            <TableHead>Last active</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {members.map((member) => (
            <TableRow key={member.id}>
              <TableCell>
                <span className="flex items-center gap-3">
                  <Avatar>
                    <AvatarFallback>{member.initials}</AvatarFallback>
                  </Avatar>
                  <span>
                    <span className="block font-medium text-ink">{member.name}</span>
                    <span className="block text-sm">{member.email}</span>
                  </span>
                </span>
              </TableCell>
              <TableCell>
                {member.role === 'owner' ? (
                  <Badge variant="accent">Owner</Badge>
                ) : (
                  <Select
                    value={member.role}
                    onValueChange={(value) => setRole(member.id, value as WorkspaceRole)}
                  >
                    <SelectTrigger
                      aria-label={`Role for ${member.name}`}
                      className="h-9 w-36 capitalize"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ROLES.map((role) => (
                        <SelectItem key={role} value={role} className="capitalize">
                          {role}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </TableCell>
              <TableCell>
                {member.status === 'invited' ? (
                  <Badge variant="warning">Invited</Badge>
                ) : member.lastActiveAt ? (
                  formatRelative(member.lastActiveAt)
                ) : (
                  'Never'
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent>
          <form onSubmit={invite} noValidate>
            <DialogHeader>
              <DialogTitle>Invite a teammate</DialogTitle>
              <DialogDescription>
                They get an email with a link that is valid for 7 days.
              </DialogDescription>
            </DialogHeader>
            <Field id="invite-email" label="Email address" error={error}>
              <Input
                type="email"
                {...fieldAria('invite-email', error)}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </Field>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setIsOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Send invitation</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

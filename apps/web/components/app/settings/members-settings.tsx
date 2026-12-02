'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { UserPlus } from 'lucide-react';
import {
  inviteCreateSchema,
  type InviteDto,
  type MemberDto,
  type WorkspaceRole,
} from '@noticelens/shared';
import { useWorkspace } from '@/components/app/workspace-context';
import { ErrorState } from '@/components/app/state/state-boundary';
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
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { describeWorkspaceError } from '@/lib/api/workspace-errors';
import { workspacesApi } from '@/lib/api/workspaces';

const INVITE_ROLES = ['admin', 'member', 'viewer'] as const;
const MEMBER_ROLE_OPTIONS: readonly WorkspaceRole[] = ['owner', 'admin', 'member', 'viewer'];

type InviteRole = (typeof INVITE_ROLES)[number];

interface Loaded {
  members: MemberDto[];
  invites: InviteDto[];
}

type LoadState = { status: 'loading' } | { status: 'error' } | ({ status: 'ready' } & Loaded);

export function MembersSettings() {
  const router = useRouter();
  const { toast } = useToast();
  const { current, user } = useWorkspace();
  const workspaceId = current.workspaceId;
  const isAdmin = current.role === 'owner' || current.role === 'admin';
  const isOwner = current.role === 'owner';
  const [load, setLoad] = React.useState<LoadState>({ status: 'loading' });
  const [reloadKey, setReloadKey] = React.useState(0);
  const [isOpen, setIsOpen] = React.useState(false);
  const [email, setEmail] = React.useState('');
  const [inviteRole, setInviteRole] = React.useState<InviteRole>('member');
  const [fieldError, setFieldError] = React.useState<string | undefined>();
  const [isSending, setIsSending] = React.useState(false);
  const [isBusy, setIsBusy] = React.useState(false);

  const guarded = async (action: () => Promise<void>) => {
    if (isBusy) return;
    setIsBusy(true);
    try {
      await action();
    } finally {
      setIsBusy(false);
    }
  };

  React.useEffect(() => {
    let isCancelled = false;
    setLoad((previous) => (previous.status === 'ready' ? previous : { status: 'loading' }));
    Promise.all([
      workspacesApi.listMembers(workspaceId),
      isAdmin
        ? workspacesApi.listInvites(workspaceId)
        : Promise.resolve({ items: [] as InviteDto[] }),
    ])
      .then(([members, invites]) => {
        if (!isCancelled) {
          setLoad({ status: 'ready', members: members.items, invites: invites.items });
        }
      })
      .catch(() => {
        if (!isCancelled) setLoad({ status: 'error' });
      });
    return () => {
      isCancelled = true;
    };
  }, [workspaceId, isAdmin, reloadKey]);

  const reload = () => setReloadKey((key) => key + 1);
  const fail = (cause: unknown) =>
    toast({
      title: 'Something went wrong',
      description: describeWorkspaceError(cause),
      tone: 'danger',
    });

  const sendInvite = async (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = inviteCreateSchema.safeParse({ email, role: inviteRole });
    if (!parsed.success) {
      setFieldError(parsed.error.issues[0]?.message);
      return;
    }
    setIsSending(true);
    try {
      await workspacesApi.createInvite(workspaceId, parsed.data);
      setEmail('');
      setFieldError(undefined);
      setIsOpen(false);
      toast({ title: 'Invitation sent', description: parsed.data.email, tone: 'success' });
      reload();
    } catch (cause) {
      setFieldError(describeWorkspaceError(cause));
    } finally {
      setIsSending(false);
    }
  };

  const changeRole = async (userId: string, role: WorkspaceRole) => {
    try {
      await workspacesApi.changeRole(workspaceId, userId, role);
      toast({ title: 'Role updated', tone: 'success' });
    } catch (cause) {
      fail(cause);
    }
    reload();
  };

  const removeMember = async (member: MemberDto) => {
    try {
      await workspacesApi.removeMember(workspaceId, member.id);
      toast({
        title: member.id === user.id ? 'You left the workspace' : 'Member removed',
        tone: 'success',
      });
      if (member.id === user.id) {
        router.push('/app');
        router.refresh();
        return;
      }
    } catch (cause) {
      fail(cause);
    }
    reload();
  };

  const revokeInvite = async (invite: InviteDto) => {
    try {
      await workspacesApi.revokeInvite(workspaceId, invite.id);
      toast({ title: 'Invitation revoked', description: invite.email, tone: 'success' });
    } catch (cause) {
      fail(cause);
    }
    reload();
  };

  if (load.status === 'loading') return <Skeleton className="h-64 w-full" />;
  if (load.status === 'error') return <ErrorState onRetry={reload} />;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">
          Members <span className="font-mono text-sm text-ink-muted">{load.members.length}</span>
        </h2>
        {isAdmin ? (
          <Button onClick={() => setIsOpen(true)}>
            <UserPlus aria-hidden /> Invite
          </Button>
        ) : null}
      </div>
      <Table aria-label="Workspace members">
        <TableHeader>
          <TableRow>
            <TableHead>Member</TableHead>
            <TableHead>Role</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {load.members.map((member) => {
            const isSelf = member.id === user.id;
            const isRoleEditable = isAdmin && (member.role !== 'owner' || isOwner) && !isSelf;
            const canRemove = isSelf || (isAdmin && member.role !== 'owner');
            return (
              <TableRow key={member.id}>
                <TableCell>
                  <span className="flex items-center gap-3">
                    <Avatar>
                      <AvatarFallback>{member.initials}</AvatarFallback>
                    </Avatar>
                    <span>
                      <span className="block font-medium text-ink">
                        {member.name}
                        {isSelf ? ' (you)' : ''}
                      </span>
                      <span className="block text-sm">{member.email}</span>
                    </span>
                  </span>
                </TableCell>
                <TableCell>
                  {isRoleEditable ? (
                    <Select
                      value={member.role}
                      onValueChange={(value) =>
                        void guarded(() => changeRole(member.id, value as WorkspaceRole))
                      }
                    >
                      <SelectTrigger
                        aria-label={`Role for ${member.name}`}
                        className="h-9 w-36 capitalize"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {MEMBER_ROLE_OPTIONS.filter((role) => role !== 'owner' || isOwner).map(
                          (role) => (
                            <SelectItem key={role} value={role} className="capitalize">
                              {role}
                            </SelectItem>
                          ),
                        )}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Badge
                      variant={member.role === 'owner' ? 'accent' : 'neutral'}
                      className="capitalize"
                    >
                      {member.role}
                    </Badge>
                  )}
                </TableCell>
                <TableCell>
                  <Badge variant="success">Active</Badge>
                </TableCell>
                <TableCell>
                  {canRemove ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => void guarded(() => removeMember(member))}
                      aria-label={isSelf ? 'Leave workspace' : `Remove ${member.name}`}
                    >
                      {isSelf ? 'Leave' : 'Remove'}
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
            );
          })}
          {load.invites.map((invite) => (
            <TableRow key={invite.id}>
              <TableCell>
                <span className="block font-medium text-ink">{invite.email}</span>
                <span className="block text-sm">Invited by {invite.invitedByName}</span>
              </TableCell>
              <TableCell>
                <Badge className="capitalize">{invite.role}</Badge>
              </TableCell>
              <TableCell>
                <Badge variant="warning">Invited</Badge>
              </TableCell>
              <TableCell>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={isBusy}
                  onClick={() => void guarded(() => revokeInvite(invite))}
                  aria-label={`Revoke invitation for ${invite.email}`}
                >
                  Revoke
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent>
          <form onSubmit={sendInvite} noValidate>
            <DialogHeader>
              <DialogTitle>Invite a teammate</DialogTitle>
              <DialogDescription>
                They get an email with a link that is valid for 7 days.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-4 py-4">
              <Field id="invite-email" label="Email address" error={fieldError}>
                <Input
                  type="email"
                  {...fieldAria('invite-email', fieldError)}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </Field>
              <Field id="invite-role" label="Role">
                <Select
                  value={inviteRole}
                  onValueChange={(value) => setInviteRole(value as InviteRole)}
                >
                  <SelectTrigger id="invite-role" className="capitalize">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {INVITE_ROLES.map((role) => (
                      <SelectItem key={role} value={role} className="capitalize">
                        {role}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setIsOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSending}>
                {isSending ? 'Sending' : 'Send invitation'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

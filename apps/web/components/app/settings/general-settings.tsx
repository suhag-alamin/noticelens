'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  TEAM_SIZES,
  workspaceStepSchema,
  type WorkspaceDetailDto,
  type WorkspaceStepInput,
} from '@noticelens/shared';
import { useWorkspace } from '@/components/app/workspace-context';
import { ErrorState } from '@/components/app/state/state-boundary';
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
import { useToast } from '@/components/ui/toast';
import { describeWorkspaceError } from '@/lib/api/workspace-errors';
import { workspacesApi } from '@/lib/api/workspaces';
import { COUNTRIES } from '@/lib/mock/tenders';
import { SettingsCard } from './settings-screen';

type LoadState =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; workspace: WorkspaceDetailDto };

function isTeamSize(value: string | null): value is WorkspaceStepInput['teamSize'] {
  return TEAM_SIZES.some((size) => size === value);
}

export function GeneralSettings() {
  const router = useRouter();
  const { toast } = useToast();
  const { current } = useWorkspace();
  const workspaceId = current.workspaceId;
  const canEdit = current.role === 'owner' || current.role === 'admin';
  const [load, setLoad] = React.useState<LoadState>({ status: 'loading' });
  const [reloadKey, setReloadKey] = React.useState(0);
  const [isDeleteOpen, setIsDeleteOpen] = React.useState(false);
  const [confirmName, setConfirmName] = React.useState('');
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | undefined>();
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<WorkspaceStepInput>({
    resolver: zodResolver(workspaceStepSchema),
    defaultValues: { name: '', country: 'DE', teamSize: '5-15' },
  });
  const country = watch('country');
  const teamSize = watch('teamSize');

  React.useEffect(() => {
    let isCancelled = false;
    setLoad({ status: 'loading' });
    workspacesApi
      .get(workspaceId)
      .then((workspace) => {
        if (isCancelled) return;
        reset({
          name: workspace.name,
          country: workspace.country || 'DE',
          teamSize: isTeamSize(workspace.teamSize) ? workspace.teamSize : '5-15',
        });
        setLoad({ status: 'ready', workspace });
      })
      .catch(() => {
        if (!isCancelled) setLoad({ status: 'error' });
      });
    return () => {
      isCancelled = true;
    };
  }, [workspaceId, reloadKey, reset]);

  const onSubmit = async (values: WorkspaceStepInput) => {
    setFormError(undefined);
    try {
      const updated = await workspacesApi.update(workspaceId, values);
      reset(values);
      setLoad({ status: 'ready', workspace: updated });
      toast({ title: 'Workspace updated', tone: 'success' });
      router.refresh();
    } catch (cause) {
      setFormError(describeWorkspaceError(cause));
    }
  };

  const onDelete = async () => {
    setIsDeleting(true);
    try {
      await workspacesApi.remove(workspaceId);
      setIsDeleteOpen(false);
      toast({ title: 'Workspace deleted', tone: 'success' });
      router.push('/app');
      router.refresh();
    } catch (cause) {
      setFormError(describeWorkspaceError(cause));
      setIsDeleteOpen(false);
    } finally {
      setIsDeleting(false);
    }
  };

  if (load.status === 'loading') return <Skeleton className="h-64 w-full" />;
  if (load.status === 'error') return <ErrorState onRetry={() => setReloadKey((key) => key + 1)} />;

  const workspaceName = load.workspace.name;

  return (
    <div className="flex flex-col gap-6">
      <SettingsCard title="Workspace" description="Shown to your team and on invitation emails.">
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex max-w-md flex-col gap-4">
          {formError ? (
            <p role="alert" className="text-sm text-danger">
              {formError}
            </p>
          ) : null}
          <Field id="ws-name" label="Workspace name" error={errors.name?.message}>
            <Input
              disabled={!canEdit}
              {...fieldAria('ws-name', errors.name?.message)}
              {...register('name')}
            />
          </Field>
          <Field id="ws-country" label="Country" error={errors.country?.message}>
            <Select
              disabled={!canEdit}
              value={country}
              onValueChange={(value) => setValue('country', value, { shouldDirty: true })}
            >
              <SelectTrigger id="ws-country">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {COUNTRIES.map((entry) => (
                  <SelectItem key={entry.code} value={entry.code}>
                    {entry.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field id="ws-size" label="Team size" error={errors.teamSize?.message}>
            <Select
              disabled={!canEdit}
              value={teamSize}
              onValueChange={(value) =>
                setValue('teamSize', value as WorkspaceStepInput['teamSize'], {
                  shouldDirty: true,
                })
              }
            >
              <SelectTrigger id="ws-size">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TEAM_SIZES.map((size) => (
                  <SelectItem key={size} value={size}>
                    {size}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {canEdit ? (
            <Button type="submit" className="self-start" disabled={!isDirty || isSubmitting}>
              {isSubmitting ? 'Saving' : 'Save changes'}
            </Button>
          ) : (
            <p className="text-sm text-ink-muted">Only owners and admins can edit these details.</p>
          )}
        </form>
      </SettingsCard>

      {current.role === 'owner' ? (
        <SettingsCard
          title="Delete workspace"
          description="Removes the workspace for every member. This cannot be undone from the app."
        >
          <Button variant="danger" onClick={() => setIsDeleteOpen(true)}>
            Delete workspace
          </Button>
          <Dialog
            open={isDeleteOpen}
            onOpenChange={(next) => {
              setIsDeleteOpen(next);
              if (!next) setConfirmName('');
            }}
          >
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Delete {workspaceName}?</DialogTitle>
                <DialogDescription>
                  Type the workspace name to confirm. Members lose access immediately.
                </DialogDescription>
              </DialogHeader>
              <Field id="ws-confirm" label="Workspace name">
                <Input
                  id="ws-confirm"
                  value={confirmName}
                  onChange={(event) => setConfirmName(event.target.value)}
                />
              </Field>
              <DialogFooter>
                <Button variant="secondary" onClick={() => setIsDeleteOpen(false)}>
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  disabled={confirmName !== workspaceName || isDeleting}
                  onClick={() => void onDelete()}
                >
                  {isDeleting ? 'Deleting' : 'Delete workspace'}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </SettingsCard>
      ) : null}
    </div>
  );
}

'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { TEAM_SIZES, workspaceStepSchema, type WorkspaceStepInput } from '@noticelens/shared';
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
import { useToast } from '@/components/ui/toast';
import { describeWorkspaceError } from '@/lib/api/workspace-errors';
import { workspacesApi } from '@/lib/api/workspaces';
import { COUNTRIES } from '@/lib/mock/tenders';
import { selectWorkspace } from '@/lib/workspace/actions';

export function CreateWorkspaceDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [error, setError] = React.useState<string | undefined>();
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<WorkspaceStepInput>({
    resolver: zodResolver(workspaceStepSchema),
    defaultValues: { name: '', country: 'DE', teamSize: '5-15' },
  });

  const onSubmit = async (values: WorkspaceStepInput) => {
    setError(undefined);
    try {
      const created = await workspacesApi.create(values);
      await selectWorkspace(created.id).catch(() => undefined);
      reset();
      onOpenChange(false);
      toast({ title: 'Workspace created', description: created.name, tone: 'success' });
      router.refresh();
    } catch (cause) {
      setError(describeWorkspaceError(cause));
    }
  };

  const handleOpenChange = (next: boolean) => {
    if (!next) {
      reset();
      setError(undefined);
    }
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <DialogHeader>
            <DialogTitle>Create a workspace</DialogTitle>
            <DialogDescription>You become the owner and can invite your team.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4 py-4">
            {error ? (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            ) : null}
            <Field id="cw-name" label="Workspace name" error={errors.name?.message}>
              <Input {...fieldAria('cw-name', errors.name?.message)} {...register('name')} />
            </Field>
            <Field id="cw-country" label="Country" error={errors.country?.message}>
              <Select
                value={watch('country')}
                onValueChange={(value) => setValue('country', value, { shouldDirty: true })}
              >
                <SelectTrigger id="cw-country">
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
            <Field id="cw-size" label="Team size" error={errors.teamSize?.message}>
              <Select
                value={watch('teamSize')}
                onValueChange={(value) =>
                  setValue('teamSize', value as WorkspaceStepInput['teamSize'], {
                    shouldDirty: true,
                  })
                }
              >
                <SelectTrigger id="cw-size">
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
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => handleOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Creating' : 'Create workspace'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

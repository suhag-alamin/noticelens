'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { workspaceStepSchema, type WorkspaceStepInput } from '@tenderlens/shared';
import { Button } from '@/components/ui/button';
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
import { COUNTRIES } from '@/lib/mock/tenders';
import { SettingsCard } from './settings-screen';

export function GeneralSettings() {
  const { toast } = useToast();
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<WorkspaceStepInput>({
    resolver: zodResolver(workspaceStepSchema),
    defaultValues: { name: 'Nordlicht Digital', country: 'DE', teamSize: '16-50' },
  });
  const country = watch('country');

  const onSubmit = async (values: WorkspaceStepInput) => {
    await new Promise((resolve) => window.setTimeout(resolve, 500));
    reset(values);
    toast({ title: 'Workspace updated', tone: 'success' });
  };

  return (
    <SettingsCard title="Workspace" description="Shown to your team and on invitation emails.">
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex max-w-md flex-col gap-4">
        <Field id="ws-name" label="Workspace name" error={errors.name?.message}>
          <Input {...fieldAria('ws-name', errors.name?.message)} {...register('name')} />
        </Field>
        <Field id="ws-country" label="Country" error={errors.country?.message}>
          <Select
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
        <Field id="ws-logo" label="Logo" hint="PNG or SVG, up to 1 MB.">
          <Input
            id="ws-logo"
            type="file"
            accept="image/png,image/svg+xml"
            aria-describedby="ws-logo-hint"
            className="pt-2"
          />
        </Field>
        <Button type="submit" className="self-start" disabled={!isDirty || isSubmitting}>
          {isSubmitting ? 'Saving' : 'Save changes'}
        </Button>
      </form>
    </SettingsCard>
  );
}

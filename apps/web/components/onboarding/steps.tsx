'use client';

import * as React from 'react';
import { useForm, type Control, type FieldErrors, type UseFormRegister } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  alertsStepSchema,
  TEAM_SIZES,
  workspaceStepSchema,
  type AlertsStepInput,
  type WorkspaceStepInput,
} from '@noticelens/shared';
import { Button } from '@/components/ui/button';
import { Field, fieldAria } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { ProfileFields, type ProfileFormValues } from '@/components/app/profile/profile-fields';
import { COUNTRIES } from '@/lib/mock/tenders';

interface WorkspaceStepProps {
  initial: WorkspaceStepInput;
  error?: string | undefined;
  onNext: (values: WorkspaceStepInput) => Promise<void>;
}

export function WorkspaceStep({ initial, error, onNext }: WorkspaceStepProps) {
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<WorkspaceStepInput>({
    resolver: zodResolver(workspaceStepSchema),
    defaultValues: initial,
  });
  const country = watch('country');
  const teamSize = watch('teamSize');
  return (
    <form onSubmit={handleSubmit(onNext)} noValidate className="flex flex-col gap-4">
      <Field
        id="ob-name"
        label="Workspace name"
        error={errors.name?.message}
        hint="Usually your company name."
      >
        <Input
          autoComplete="organization"
          {...fieldAria('ob-name', errors.name?.message, 'hint')}
          {...register('name')}
        />
      </Field>
      <Field id="ob-country" label="Country" error={errors.country?.message}>
        <Select
          value={country}
          onValueChange={(value) => setValue('country', value, { shouldValidate: true })}
        >
          <SelectTrigger id="ob-country" aria-invalid={errors.country ? true : undefined}>
            <SelectValue placeholder="Choose a country" />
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
      <Field id="ob-size" label="Team size" error={errors.teamSize?.message}>
        <Select
          value={teamSize}
          onValueChange={(value) =>
            setValue('teamSize', value as WorkspaceStepInput['teamSize'], { shouldValidate: true })
          }
        >
          <SelectTrigger id="ob-size" aria-invalid={errors.teamSize ? true : undefined}>
            <SelectValue placeholder="Choose a size" />
          </SelectTrigger>
          <SelectContent>
            {TEAM_SIZES.map((size) => (
              <SelectItem key={size} value={size}>
                {size} people
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <Button type="submit" size="lg" className="self-end" disabled={isSubmitting}>
        {isSubmitting ? 'Creating workspace' : 'Continue'}
      </Button>
    </form>
  );
}

interface PreferencesStepProps {
  control: Control<ProfileFormValues>;
  register: UseFormRegister<ProfileFormValues>;
  errors: FieldErrors<ProfileFormValues>;
  onBack: () => void;
  onNext: () => void;
}

export function PreferencesStep({
  control,
  register,
  errors,
  onBack,
  onNext,
}: PreferencesStepProps) {
  return (
    <div className="flex flex-col gap-5">
      <ProfileFields
        section="preferences"
        control={control}
        register={register}
        errors={errors}
        idPrefix="ob-pref"
      />
      <div className="flex justify-between gap-3">
        <Button variant="ghost" onClick={onBack}>
          Back
        </Button>
        <Button size="lg" onClick={onNext}>
          Continue
        </Button>
      </div>
    </div>
  );
}

interface AlertsStepProps {
  initial: AlertsStepInput;
  error?: string | undefined;
  onBack: () => void;
  onFinish: (values: AlertsStepInput) => Promise<void>;
}

export function AlertsStep({ initial, error, onBack, onFinish }: AlertsStepProps) {
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<AlertsStepInput>({
    resolver: zodResolver(alertsStepSchema),
    defaultValues: initial,
  });
  const isDigestOn = watch('isDigestOn');
  return (
    <form onSubmit={handleSubmit(onFinish)} noValidate className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-4">
        <div>
          <Label htmlFor="ob-digest" className="text-base">
            Daily email digest
          </Label>
          <p id="ob-digest-hint" className="text-sm text-ink-muted">
            New matches above score 70. No email on quiet days.
          </p>
        </div>
        <Switch
          id="ob-digest"
          aria-describedby="ob-digest-hint"
          checked={isDigestOn}
          onCheckedChange={(checked) => setValue('isDigestOn', checked)}
        />
      </div>
      <Field id="ob-time" label="Send at (your local time)" error={errors.digestTime?.message}>
        <Input
          type="time"
          disabled={!isDigestOn}
          className="w-40 font-mono"
          {...fieldAria('ob-time', errors.digestTime?.message)}
          {...register('digestTime')}
        />
      </Field>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex justify-between gap-3">
        <Button type="button" variant="ghost" onClick={onBack} disabled={isSubmitting}>
          Back
        </Button>
        <Button type="submit" size="lg" disabled={isSubmitting}>
          {isSubmitting ? 'Saving your profile' : 'Finish and see matches'}
        </Button>
      </div>
    </form>
  );
}

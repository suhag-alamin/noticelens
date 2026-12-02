'use client';

import * as React from 'react';
import { Controller, type Control, type FieldErrors, type UseFormRegister } from 'react-hook-form';
import type { ProfileFormInput } from '@noticelens/shared';
import { Field, fieldAria } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { SERVICE_SUGGESTIONS } from '@/lib/mock/profiles';
import { ChipInput } from './chip-input';
import { CountryMultiSelect } from './country-multiselect';
import { CpvPicker } from './cpv-picker';

export type ProfileFormValues = ProfileFormInput;

interface ProfileFieldsProps {
  section: 'profile' | 'preferences' | 'all';
  control: Control<ProfileFormValues>;
  register: UseFormRegister<ProfileFormValues>;
  errors: FieldErrors<ProfileFormValues>;
  idPrefix?: string;
}

export function ProfileFields({
  section,
  control,
  register,
  errors,
  idPrefix = 'pf',
}: ProfileFieldsProps) {
  const showProfile = section !== 'preferences';
  const showPreferences = section !== 'profile';
  return (
    <div className="flex flex-col gap-5">
      {showProfile ? (
        <>
          <Field id={`${idPrefix}-summary`} label="Company summary" error={errors.summary?.message}>
            <Textarea
              rows={4}
              {...fieldAria(`${idPrefix}-summary`, errors.summary?.message)}
              {...register('summary')}
            />
          </Field>
          <Controller
            control={control}
            name="services"
            render={({ field }) => (
              <ChipInput
                id={`${idPrefix}-services`}
                label="Services"
                values={field.value}
                onChange={field.onChange}
                suggestions={SERVICE_SUGGESTIONS}
                error={errors.services?.message}
              />
            )}
          />
          <Controller
            control={control}
            name="sectors"
            render={({ field }) => (
              <ChipInput
                id={`${idPrefix}-sectors`}
                label="Sectors"
                values={field.value}
                onChange={field.onChange}
                error={errors.sectors?.message}
              />
            )}
          />
          <Controller
            control={control}
            name="technologies"
            render={({ field }) => (
              <ChipInput
                id={`${idPrefix}-tech`}
                label="Technologies"
                values={field.value}
                onChange={field.onChange}
                error={errors.technologies?.message}
              />
            )}
          />
          <Controller
            control={control}
            name="certifications"
            render={({ field }) => (
              <ChipInput
                id={`${idPrefix}-certs`}
                label="Certifications"
                values={field.value}
                onChange={field.onChange}
                error={errors.certifications?.message}
              />
            )}
          />
        </>
      ) : null}
      {showPreferences ? (
        <>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">Typical contract value (EUR)</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id={`${idPrefix}-min`} label="Minimum" error={errors.valueMinEur?.message}>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1000}
                  className="font-mono"
                  {...fieldAria(`${idPrefix}-min`, errors.valueMinEur?.message)}
                  {...register('valueMinEur', { valueAsNumber: true })}
                />
              </Field>
              <Field id={`${idPrefix}-max`} label="Maximum" error={errors.valueMaxEur?.message}>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1000}
                  className="font-mono"
                  {...fieldAria(`${idPrefix}-max`, errors.valueMaxEur?.message)}
                  {...register('valueMaxEur', { valueAsNumber: true })}
                />
              </Field>
            </div>
          </fieldset>
          <Controller
            control={control}
            name="countries"
            render={({ field }) => (
              <CountryMultiSelect
                legend="Countries to watch"
                values={field.value}
                onChange={field.onChange}
                error={errors.countries?.message}
              />
            )}
          />
          <Controller
            control={control}
            name="cpvCodes"
            render={({ field }) => (
              <CpvPicker
                id={`${idPrefix}-cpv`}
                values={field.value}
                onChange={field.onChange}
                error={errors.cpvCodes?.message ?? errors.cpvCodes?.root?.message}
              />
            )}
          />
        </>
      ) : null}
    </div>
  );
}

'use client';

import * as React from 'react';
import { Check } from 'lucide-react';
import { COUNTRIES } from '@/lib/mock/tenders';
import { cn } from '@/lib/utils';

interface CountryMultiSelectProps {
  legend: string;
  values: readonly string[];
  onChange: (values: string[]) => void;
  error?: string | undefined;
}

export function CountryMultiSelect({ legend, values, onChange, error }: CountryMultiSelectProps) {
  const toggle = (code: string) =>
    onChange(values.includes(code) ? values.filter((entry) => entry !== code) : [...values, code]);
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {COUNTRIES.map((country) => {
          const isOn = values.includes(country.code);
          return (
            <button
              key={country.code}
              type="button"
              aria-pressed={isOn}
              onClick={() => toggle(country.code)}
              className={cn(
                'inline-flex h-11 items-center gap-1.5 rounded border px-3 text-sm',
                isOn
                  ? 'border-accent bg-accent-soft font-medium text-accent'
                  : 'border-border-strong bg-surface-raised text-ink hover:bg-surface-sunken',
              )}
            >
              {isOn ? <Check className="size-4" aria-hidden /> : null}
              {country.name}
            </button>
          );
        })}
      </div>
      <p className="text-sm text-ink-muted">{values.length} selected</p>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

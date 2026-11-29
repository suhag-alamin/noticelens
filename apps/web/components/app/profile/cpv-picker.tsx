'use client';

import * as React from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CPV_CATALOG } from '@/lib/mock/tenders';

interface CpvPickerProps {
  id: string;
  values: readonly string[];
  onChange: (values: string[]) => void;
  error?: string | undefined;
}

export function CpvPicker({ id, values, onChange, error }: CpvPickerProps) {
  const [query, setQuery] = React.useState('');
  const filtered = CPV_CATALOG.filter((cpv) =>
    `${cpv.code} ${cpv.label}`.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const toggle = (code: string, isChecked: boolean) =>
    onChange(isChecked ? [...values, code] : values.filter((entry) => entry !== code));

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium">CPV codes</legend>
      <Label htmlFor={`${id}-search`} className="sr-only">
        Search CPV codes
      </Label>
      <Input
        id={`${id}-search`}
        type="search"
        placeholder="Search by code or name"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <ul className="max-h-52 overflow-y-auto rounded border border-border">
        {filtered.length === 0 ? (
          <li className="px-3 py-3 text-sm text-ink-muted">No CPV code matches.</li>
        ) : null}
        {filtered.map((cpv) => {
          const checkboxId = `${id}-${cpv.code}`;
          return (
            <li
              key={cpv.code}
              className="flex min-h-11 items-center gap-3 border-b border-border px-3 last:border-b-0"
            >
              <Checkbox
                id={checkboxId}
                checked={values.includes(cpv.code)}
                onCheckedChange={(checked) => toggle(cpv.code, checked === true)}
              />
              <Label htmlFor={checkboxId} className="flex flex-1 items-center gap-2 font-normal">
                <span className="font-mono">{cpv.code}</span>
                <span className="text-ink-muted">{cpv.label}</span>
              </Label>
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-ink-muted">
        {values.length} selected. AI pre-fills these from your description.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

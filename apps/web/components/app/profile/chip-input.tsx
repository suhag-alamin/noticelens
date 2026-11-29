'use client';

import * as React from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, fieldAria } from '@/components/ui/field';

interface ChipInputProps {
  id: string;
  label: string;
  values: readonly string[];
  onChange: (values: string[]) => void;
  suggestions?: readonly string[];
  error?: string | undefined;
  hint?: string;
  placeholder?: string;
}

export function ChipInput({
  id,
  label,
  values,
  onChange,
  suggestions = [],
  error,
  hint,
  placeholder,
}: ChipInputProps) {
  const [draft, setDraft] = React.useState('');

  const add = (raw: string) => {
    const value = raw.trim();
    if (!value || values.some((entry) => entry.toLowerCase() === value.toLowerCase())) {
      setDraft('');
      return;
    }
    onChange([...values, value]);
    setDraft('');
  };

  const remaining = suggestions.filter((entry) => !values.includes(entry)).slice(0, 5);

  return (
    <Field id={id} label={label} error={error} {...(hint ? { hint } : {})}>
      {values.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label={`${label}, selected`}>
          {values.map((value) => (
            <li
              key={value}
              className="inline-flex items-center gap-1 rounded-pill bg-accent-soft py-0.5 pr-0.5 pl-3 text-sm text-accent"
            >
              {value}
              <button
                type="button"
                aria-label={`Remove ${value}`}
                onClick={() => onChange(values.filter((entry) => entry !== value))}
                className="inline-flex size-7 items-center justify-center rounded-pill hover:bg-highlight hover:text-ink"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex gap-2">
        <Input
          {...fieldAria(id, error, hint)}
          value={draft}
          placeholder={placeholder ?? 'Type and press Enter'}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ',') {
              event.preventDefault();
              add(draft);
            }
            if (event.key === 'Backspace' && draft === '' && values.length > 0) {
              onChange(values.slice(0, -1));
            }
          }}
        />
        <Button
          type="button"
          variant="secondary"
          onClick={() => add(draft)}
          disabled={draft.trim() === ''}
        >
          Add
        </Button>
      </div>
      {remaining.length > 0 ? (
        <p className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
          Suggestions:
          {remaining.map((entry) => (
            <button
              key={entry}
              type="button"
              onClick={() => add(entry)}
              className="inline-flex min-h-8 items-center rounded-pill border border-border-strong px-2.5 text-sm text-ink hover:bg-surface-sunken"
            >
              + {entry}
            </button>
          ))}
        </p>
      ) : null}
    </Field>
  );
}

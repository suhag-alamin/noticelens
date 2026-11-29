'use client';

import * as React from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { COUNTRIES } from '@/lib/mock/tenders';
import type { DeadlineFilter, FeedFilters, StatusFilter } from './feed-filters';

interface FilterRailProps {
  filters: FeedFilters;
  countryCounts: Readonly<Record<string, number>>;
  onChange: (patch: Partial<FeedFilters>) => void;
  onReset: () => void;
}

const DEADLINE_OPTIONS: readonly { value: DeadlineFilter; label: string }[] = [
  { value: '14', label: 'Within 14 days' },
  { value: '30', label: 'Within 30 days' },
  { value: 'any', label: 'Any' },
];

const STATUS_OPTIONS: readonly { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'Open (not dismissed)' },
  { value: 'new', label: 'New' },
  { value: 'seen', label: 'Seen' },
  { value: 'saved', label: 'Saved' },
  { value: 'dismissed', label: 'Dismissed' },
];

function numberOrNull(raw: string): number | null {
  const digits = raw.replace(/[^0-9]/g, '');
  return digits === '' ? null : Number(digits);
}

export function FilterRail({ filters, countryCounts, onChange, onReset }: FilterRailProps) {
  const toggleCountry = (code: string, isChecked: boolean) => {
    const next = isChecked
      ? [...filters.countries, code]
      : filters.countries.filter((entry) => entry !== code);
    onChange({ countries: next });
  };

  return (
    <form
      aria-label="Filters"
      onSubmit={(event) => event.preventDefault()}
      className="flex flex-col gap-5 rounded-lg border border-border bg-card p-4"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold">Filters</h2>
        <Button type="button" variant="link" size="sm" onClick={onReset}>
          Reset
        </Button>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="min-score">
          Minimum score: <span className="font-mono">{filters.minScore}</span>
        </Label>
        <input
          id="min-score"
          type="range"
          min={0}
          max={100}
          step={5}
          value={filters.minScore}
          onChange={(event) => onChange({ minScore: Number(event.target.value) })}
          className="h-11 w-full accent-accent"
        />
      </div>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-sm font-medium">Status</legend>
        <Select
          value={filters.status}
          onValueChange={(value) => onChange({ status: value as StatusFilter })}
        >
          <SelectTrigger aria-label="Status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STATUS_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </fieldset>
      <fieldset className="flex flex-col">
        <legend className="mb-1 text-sm font-medium">Country</legend>
        {COUNTRIES.slice(0, 8).map((country) => {
          const id = `country-${country.code}`;
          return (
            <div key={country.code} className="flex min-h-11 items-center gap-3">
              <Checkbox
                id={id}
                checked={filters.countries.includes(country.code)}
                onCheckedChange={(checked) => toggleCountry(country.code, checked === true)}
              />
              <Label htmlFor={id} className="flex flex-1 items-center justify-between font-normal">
                {country.name}
                <span className="font-mono text-xs text-ink-muted">
                  {countryCounts[country.code] ?? 0}
                </span>
              </Label>
            </div>
          );
        })}
      </fieldset>
      <fieldset className="flex flex-col">
        <legend className="mb-1 text-sm font-medium">Deadline</legend>
        {DEADLINE_OPTIONS.map((option) => {
          const id = `deadline-${option.value}`;
          return (
            <label
              key={option.value}
              htmlFor={id}
              className="flex min-h-11 items-center gap-3 text-base"
            >
              <input
                id={id}
                type="radio"
                name="deadline"
                value={option.value}
                checked={filters.deadline === option.value}
                onChange={() => onChange({ deadline: option.value })}
                className="size-5 accent-accent"
              />
              {option.label}
            </label>
          );
        })}
      </fieldset>
      <div className="flex flex-col gap-2">
        <Label htmlFor="cpv-filter">CPV code starts with</Label>
        <Input
          id="cpv-filter"
          inputMode="numeric"
          placeholder="72"
          className="font-mono"
          value={filters.cpv}
          onChange={(event) =>
            onChange({ cpv: event.target.value.replace(/[^0-9]/g, '').slice(0, 8) })
          }
        />
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Value (EUR)</legend>
        <div className="grid grid-cols-2 gap-2">
          <Input
            aria-label="Minimum value in EUR"
            inputMode="numeric"
            placeholder="Min"
            className="font-mono"
            value={filters.valueMin?.toLocaleString('en-GB') ?? ''}
            onChange={(event) => onChange({ valueMin: numberOrNull(event.target.value) })}
          />
          <Input
            aria-label="Maximum value in EUR"
            inputMode="numeric"
            placeholder="Max"
            className="font-mono"
            value={filters.valueMax?.toLocaleString('en-GB') ?? ''}
            onChange={(event) => onChange({ valueMax: numberOrNull(event.target.value) })}
          />
        </div>
      </fieldset>
    </form>
  );
}

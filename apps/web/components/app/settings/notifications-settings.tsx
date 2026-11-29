'use client';

import * as React from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { SettingsCard } from './settings-screen';

const OPTIONS = [
  {
    id: 'digest',
    label: 'Daily email digest',
    hint: 'New matches above your threshold. No email on quiet days.',
    isOn: true,
  },
  {
    id: 'deadline',
    label: 'Deadline reminders',
    hint: '7 and 2 days before the deadline of saved tenders.',
    isOn: true,
  },
  {
    id: 'assigned',
    label: 'Assignments',
    hint: 'When a teammate assigns a tender to you.',
    isOn: true,
  },
  { id: 'mention', label: 'Mentions', hint: 'When someone mentions you in a note.', isOn: false },
] as const;

export function NotificationsSettings() {
  const [values, setValues] = React.useState<Record<string, boolean>>(() =>
    Object.fromEntries(OPTIONS.map((option) => [option.id, option.isOn])),
  );
  return (
    <SettingsCard
      title="Email and in-app notifications"
      description="Applies to you only. Every email has a one-click unsubscribe link."
    >
      <ul className="flex flex-col divide-y divide-border">
        {OPTIONS.map((option) => (
          <li key={option.id} className="flex items-center justify-between gap-4 py-3">
            <div>
              <Label htmlFor={`n-${option.id}`} className="text-base">
                {option.label}
              </Label>
              <p id={`n-${option.id}-hint`} className="text-sm text-ink-muted">
                {option.hint}
              </p>
            </div>
            <Switch
              id={`n-${option.id}`}
              aria-describedby={`n-${option.id}-hint`}
              checked={values[option.id] ?? false}
              onCheckedChange={(checked) =>
                setValues((current) => ({ ...current, [option.id]: checked }))
              }
            />
          </li>
        ))}
      </ul>
      <div className="mt-4 flex max-w-xs flex-col gap-1.5">
        <Label htmlFor="digest-time">Digest time (your local time)</Label>
        <Input id="digest-time" type="time" defaultValue="08:00" className="font-mono" />
      </div>
    </SettingsCard>
  );
}

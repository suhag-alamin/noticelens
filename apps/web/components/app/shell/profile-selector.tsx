'use client';

import * as React from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useActiveProfile } from '@/components/app/profile/use-active-profile';

export function ProfileSelector({ className }: { className?: string }) {
  const { profile, profiles, select } = useActiveProfile();
  return (
    <Select value={profile?.id ?? ''} onValueChange={select} disabled={profiles.length === 0}>
      <SelectTrigger aria-label="Active company profile" className={className}>
        <SelectValue placeholder="No profile" />
      </SelectTrigger>
      <SelectContent>
        {profiles.map((entry) => (
          <SelectItem key={entry.id} value={entry.id}>
            {entry.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

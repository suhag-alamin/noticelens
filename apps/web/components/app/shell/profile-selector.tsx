'use client';

import * as React from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { PROFILES } from '@/lib/mock/profiles';
import { useAppStore } from '@/components/app/app-store';

export function ProfileSelector({ className }: { className?: string }) {
  const { state, setProfile } = useAppStore();
  return (
    <Select value={state.profileId} onValueChange={setProfile}>
      <SelectTrigger aria-label="Active company profile" className={className}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {PROFILES.map((profile) => (
          <SelectItem key={profile.id} value={profile.id}>
            {profile.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

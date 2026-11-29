'use client';

import * as React from 'react';
import Link from 'next/link';
import { Pencil, Plus } from 'lucide-react';
import type { AlertDto } from '@tenderlens/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, fieldAria } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/toast';
import { ScoreBadge } from '@/components/tl/score-badge';
import { BlockSkeleton, PageHeader } from '@/components/app/page-header';

import { useAppStore } from '@/components/app/app-store';
import { formatRelative } from '@/lib/format';
import { getFeed } from '@/lib/mock/matches';
import { PROFILES } from '@/lib/mock/profiles';
import { ALERTS } from '@/lib/mock/workspace';

const PREVIEW_COUNT = 3;
const FREQUENCIES = ['instant', 'daily', 'weekly'] as const;

export function AlertsSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <BlockSkeleton className="h-10 w-48" />
      <BlockSkeleton className="h-28" />
      <BlockSkeleton className="h-28" />
    </div>
  );
}

const BLANK: AlertDto = {
  id: 'new',
  name: '',
  profileId: 'p1',
  minScore: 70,
  countries: [],
  frequency: 'daily',
  channel: 'email',
  isActive: true,
  lastSentAt: null,
};

export function AlertsView() {
  const { state } = useAppStore();
  const { toast } = useToast();
  const [alerts, setAlerts] = React.useState<readonly AlertDto[]>(ALERTS);
  const [editing, setEditing] = React.useState<AlertDto | null>(null);
  const [nameError, setNameError] = React.useState<string | undefined>();

  const preview = getFeed(state.profileId)
    .filter((item) => item.match.score >= 80 && item.match.status === 'new')
    .slice(0, PREVIEW_COUNT);

  const toggle = (id: string, isActive: boolean) =>
    setAlerts((current) =>
      current.map((alert) => (alert.id === id ? { ...alert, isActive } : alert)),
    );

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    if (editing.name.trim().length < 2) {
      setNameError('Give the alert a name.');
      return;
    }
    setNameError(undefined);
    const next = editing.id === 'new' ? { ...editing, id: `a${alerts.length + 1}` } : editing;
    setAlerts((current) =>
      editing.id === 'new'
        ? [...current, next]
        : current.map((alert) => (alert.id === next.id ? next : alert)),
    );
    setEditing(null);
    toast({ title: 'Alert saved', tone: 'success' });
  };

  return (
    <div>
      <PageHeader
        title="Alerts"
        description="Saved searches that email you or notify you in the app."
        actions={
          <Button
            onClick={() => {
              setNameError(undefined);
              setEditing(BLANK);
            }}
          >
            <Plus aria-hidden /> New alert
          </Button>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[1fr_24rem]">
        <ul className="flex flex-col gap-3" aria-label="Your alerts">
          {alerts.map((alert) => {
            const profile = PROFILES.find((entry) => entry.id === alert.profileId);
            return (
              <li
                key={alert.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-card p-4"
              >
                <div className="min-w-0">
                  <h2 className="text-base font-semibold">{alert.name}</h2>
                  <p className="text-sm text-ink-muted">
                    {profile?.name}, score {alert.minScore}+,{' '}
                    {alert.countries.length > 0 ? alert.countries.join(', ') : 'all countries'}
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                    <Badge variant="neutral" className="capitalize">
                      {alert.frequency}
                    </Badge>
                    <Badge variant="outline">
                      {alert.channel === 'email' ? 'Email' : 'In app'}
                    </Badge>
                    <span className="text-ink-muted">
                      {alert.lastSentAt
                        ? `Last sent ${formatRelative(alert.lastSentAt)}`
                        : 'Not sent yet'}
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <Switch
                    checked={alert.isActive}
                    onCheckedChange={(checked) => toggle(alert.id, checked)}
                    aria-label={`${alert.name} is ${alert.isActive ? 'on' : 'off'}`}
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setNameError(undefined);
                      setEditing(alert);
                    }}
                  >
                    <Pencil aria-hidden /> Edit<span className="sr-only"> {alert.name}</span>
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Tomorrow&apos;s digest</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {preview.length === 0 ? (
                <p className="text-sm text-ink-muted">
                  Nothing new above your threshold yet. No email is sent on quiet days.
                </p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {preview.map(({ tender, match }) => (
                    <li key={tender.id} className="flex items-center gap-3">
                      <ScoreBadge score={match.score} className="size-9 text-sm" />
                      <Link
                        href={`/app/tenders/${tender.id}`}
                        className="text-sm font-medium hover:underline"
                      >
                        {tender.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-xs text-ink-muted">
                Sent once per day at your chosen time, with a one-click unsubscribe link.
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Delivery history</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-col gap-2 text-sm">
                {alerts
                  .filter((alert) => alert.lastSentAt)
                  .map((alert) => (
                    <li key={alert.id} className="flex justify-between gap-3">
                      <span>{alert.name}</span>
                      <span className="text-ink-muted">
                        {formatRelative(alert.lastSentAt ?? '')}
                      </span>
                    </li>
                  ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>
      <Sheet
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{editing?.id === 'new' ? 'New alert' : 'Edit alert'}</SheetTitle>
            <SheetDescription>
              Choose what to watch and how often to hear about it.
            </SheetDescription>
          </SheetHeader>
          {editing ? (
            <form onSubmit={save} className="flex flex-1 flex-col gap-4 overflow-y-auto">
              <Field id="alert-name" label="Name" error={nameError}>
                <Input
                  {...fieldAria('alert-name', nameError)}
                  value={editing.name}
                  onChange={(event) => setEditing({ ...editing, name: event.target.value })}
                />
              </Field>
              <Field id="alert-profile" label="Profile">
                <Select
                  value={editing.profileId}
                  onValueChange={(value) => setEditing({ ...editing, profileId: value })}
                >
                  <SelectTrigger id="alert-profile">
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
              </Field>
              <Field id="alert-score" label={`Minimum score: ${editing.minScore}`}>
                <input
                  id="alert-score"
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={editing.minScore}
                  onChange={(event) =>
                    setEditing({ ...editing, minScore: Number(event.target.value) })
                  }
                  className="h-11 w-full accent-accent"
                />
              </Field>
              <Field id="alert-frequency" label="Frequency">
                <Select
                  value={editing.frequency}
                  onValueChange={(value) =>
                    setEditing({ ...editing, frequency: value as AlertDto['frequency'] })
                  }
                >
                  <SelectTrigger id="alert-frequency">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FREQUENCIES.map((frequency) => (
                      <SelectItem key={frequency} value={frequency} className="capitalize">
                        {frequency}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field id="alert-channel" label="Channel">
                <Select
                  value={editing.channel}
                  onValueChange={(value) =>
                    setEditing({ ...editing, channel: value as AlertDto['channel'] })
                  }
                >
                  <SelectTrigger id="alert-channel">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="email">Email</SelectItem>
                    <SelectItem value="in-app">In app</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Button type="submit" className="mt-auto">
                Save alert
              </Button>
            </form>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}

'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Field, fieldAria } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { describeIngestionError } from '@/lib/api/ingestion-errors';
import { ingestionApi } from '@/lib/api/ingestion';
import { validateBackfillRange } from '@/lib/ingestion-view';

export function BackfillForm({ onQueued }: { onQueued: () => void }) {
  const { toast } = useToast();
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const [error, setError] = React.useState<string | undefined>();
  const [isBusy, setIsBusy] = React.useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const problem = validateBackfillRange(from, to, new Date().toISOString().slice(0, 10));
    setError(problem);
    if (problem) return;
    setIsBusy(true);
    try {
      const accepted = await ingestionApi.backfill(from, to);
      toast({
        title: 'Backfill queued',
        description: `${from} to ${to}, ${accepted.days} ${accepted.days === 1 ? 'day' : 'days'}, one window per day.`,
        tone: 'success',
      });
      onQueued();
    } catch (cause) {
      setError(describeIngestionError(cause));
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <section
      aria-labelledby="backfill-heading"
      className="rounded-lg border border-border bg-surface-raised p-5"
    >
      <h2 id="backfill-heading" className="text-lg font-semibold">
        Manual backfill
      </h2>
      <form onSubmit={submit} noValidate className="mt-3 flex flex-wrap items-start gap-4">
        <Field id="bf-from" label="From">
          <Input
            type="date"
            {...fieldAria('bf-from', undefined)}
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          />
        </Field>
        <Field id="bf-to" label="To" error={error}>
          <Input
            type="date"
            {...fieldAria('bf-to', error)}
            value={to}
            onChange={(event) => setTo(event.target.value)}
          />
        </Field>
        <Button type="submit" className="mt-6" disabled={isBusy}>
          Queue backfill
        </Button>
      </form>
    </section>
  );
}

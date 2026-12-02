'use client';

import * as React from 'react';
import { RotateCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, fieldAria } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { formatDateTime } from '@/lib/format';
import { INGEST_FAILURES, INGEST_RUNS } from '@/lib/mock/admin';
import type { IngestRunDto } from '@noticelens/shared';

const STATUS_VARIANT: Record<IngestRunDto['status'], 'success' | 'warning' | 'danger' | 'accent'> =
  {
    success: 'success',
    partial: 'warning',
    failed: 'danger',
    running: 'accent',
  };

const MAX_BACKFILL_DAYS = 30;

export function IngestionView() {
  const { toast } = useToast();
  const [failures, setFailures] = React.useState(INGEST_FAILURES);
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const [error, setError] = React.useState<string | undefined>();

  const backfill = (event: React.FormEvent) => {
    event.preventDefault();
    if (!from || !to) return setError('Choose both dates.');
    const days = (new Date(to).getTime() - new Date(from).getTime()) / 86_400_000;
    if (days < 0) return setError('The end date must be after the start date.');
    if (days > MAX_BACKFILL_DAYS)
      return setError(`Backfill is limited to ${MAX_BACKFILL_DAYS} days at a time.`);
    setError(undefined);
    toast({
      title: 'Backfill queued',
      description: `${from} to ${to}, chunked by day.`,
      tone: 'success',
    });
  };

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="runs-heading" className="flex flex-col gap-3">
        <h2 id="runs-heading" className="text-lg font-semibold">
          Recent runs
        </h2>
        <Table aria-labelledby="runs-heading">
          <TableHeader>
            <TableRow>
              <TableHead>Run</TableHead>
              <TableHead>Started</TableHead>
              <TableHead className="text-right">Fetched</TableHead>
              <TableHead className="text-right">New</TableHead>
              <TableHead className="text-right">Updated</TableHead>
              <TableHead className="text-right">Failed</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {INGEST_RUNS.map((run) => (
              <TableRow key={run.id}>
                <TableCell className="font-mono text-ink">{run.id}</TableCell>
                <TableCell>{formatDateTime(run.startedAt)}</TableCell>
                <TableCell className="text-right font-mono">{run.fetched}</TableCell>
                <TableCell className="text-right font-mono">{run.created}</TableCell>
                <TableCell className="text-right font-mono">{run.updated}</TableCell>
                <TableCell className="text-right font-mono">{run.failed}</TableCell>
                <TableCell>
                  <Badge variant={STATUS_VARIANT[run.status]} className="capitalize">
                    {run.status}
                  </Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
      <section aria-labelledby="fail-heading" className="flex flex-col gap-3">
        <h2 id="fail-heading" className="text-lg font-semibold">
          Failed items
        </h2>
        {failures.length === 0 ? (
          <p className="rounded-lg border border-border bg-card px-4 py-6 text-sm text-ink-muted">
            No failed items. Everything is processed.
          </p>
        ) : (
          <Table aria-labelledby="fail-heading">
            <TableHeader>
              <TableRow>
                <TableHead>Notice</TableHead>
                <TableHead>Stage</TableHead>
                <TableHead>Error</TableHead>
                <TableHead className="text-right">Attempts</TableHead>
                <TableHead>
                  <span className="sr-only">Action</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {failures.map((failure) => (
                <TableRow key={failure.id}>
                  <TableCell className="font-mono text-ink">{failure.publicationNumber}</TableCell>
                  <TableCell className="capitalize">{failure.stage}</TableCell>
                  <TableCell>{failure.error}</TableCell>
                  <TableCell className="text-right font-mono">{failure.attempts}</TableCell>
                  <TableCell>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setFailures((current) =>
                          current.filter((entry) => entry.id !== failure.id),
                        );
                        toast({
                          title: 'Retry queued',
                          description: failure.publicationNumber,
                          tone: 'success',
                        });
                      }}
                    >
                      <RotateCw aria-hidden /> Retry
                      <span className="sr-only"> {failure.publicationNumber}</span>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
      <section
        aria-labelledby="backfill-heading"
        className="rounded-lg border border-border bg-card p-5"
      >
        <h2 id="backfill-heading" className="text-lg font-semibold">
          Manual backfill
        </h2>
        <form onSubmit={backfill} noValidate className="mt-3 flex flex-wrap items-start gap-4">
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
          <Button type="submit" className="mt-6">
            Queue backfill
          </Button>
        </form>
      </section>
    </div>
  );
}

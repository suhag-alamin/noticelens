import type { IngestRunDto } from '@noticelens/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatDate, formatDateTime, formatNumber } from '@/lib/format';
import { RUN_STATUS_BADGE, formatDuration } from '@/lib/ingestion-view';

interface RunsTableProps {
  runs: readonly IngestRunDto[];
  hasMore: boolean;
  isLoadingMore: boolean;
  onMore: () => void;
}

export function RunsTable({ runs, hasMore, isLoadingMore, onMore }: RunsTableProps) {
  return (
    <section aria-labelledby="runs-heading" className="flex flex-col gap-3">
      <h2 id="runs-heading" className="text-lg font-semibold">
        Recent runs
      </h2>
      {runs.length === 0 ? (
        <p className="rounded-lg border border-border bg-surface-raised px-4 py-6 text-sm text-ink-muted">
          No runs yet. The first run starts within the hour.
        </p>
      ) : (
        <Table aria-labelledby="runs-heading">
          <TableHeader>
            <TableRow>
              <TableHead>Started</TableHead>
              <TableHead>Kind</TableHead>
              <TableHead>Window</TableHead>
              <TableHead className="text-right">Fetched</TableHead>
              <TableHead className="text-right">New</TableHead>
              <TableHead className="text-right">Versions</TableHead>
              <TableHead className="text-right">Unchanged</TableHead>
              <TableHead className="text-right">Failed</TableHead>
              <TableHead>Duration</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {runs.map((run) => {
              const badge = RUN_STATUS_BADGE[run.status];
              return (
                <TableRow key={run.id}>
                  <TableCell className="whitespace-nowrap">
                    {run.startedAt ? formatDateTime(run.startedAt) : 'Not started'}
                  </TableCell>
                  <TableCell className="capitalize">{run.kind}</TableCell>
                  <TableCell className="whitespace-nowrap font-mono">
                    {formatDate(run.windowFrom)} to {formatDate(run.windowTo)}
                  </TableCell>
                  <TableCell className="text-right font-mono">
                    {formatNumber(run.fetched)}
                  </TableCell>
                  <TableCell className="text-right font-mono">
                    {formatNumber(run.createdNew)}
                  </TableCell>
                  <TableCell className="text-right font-mono">
                    {formatNumber(run.versioned)}
                  </TableCell>
                  <TableCell className="text-right font-mono">
                    {formatNumber(run.unchanged)}
                  </TableCell>
                  <TableCell className="text-right font-mono">{formatNumber(run.failed)}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    {formatDuration(run.durationMs)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={badge.variant}>{badge.label}</Badge>
                    {run.error ? (
                      <p className="mt-1 max-w-64 text-xs text-ink-muted">{run.error}</p>
                    ) : null}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
      {hasMore ? (
        <Button
          variant="secondary"
          className="self-start"
          disabled={isLoadingMore}
          onClick={onMore}
        >
          Load more runs
        </Button>
      ) : null}
    </section>
  );
}

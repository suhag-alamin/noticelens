import { RotateCw } from 'lucide-react';
import type { IngestFailureDto } from '@noticelens/shared';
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
import type { FailureState } from '@/lib/api/ingestion';

const RETRYABLE_STAGES = new Set(['fetch', 'normalize', 'upsert']);

const FILTERS: ReadonlyArray<{ state: FailureState; label: string }> = [
  { state: 'open', label: 'Open' },
  { state: 'dead_lettered', label: 'Dead lettered' },
];

interface FailuresTableProps {
  failures: readonly IngestFailureDto[];
  state: FailureState;
  queued: ReadonlySet<string>;
  hasMore: boolean;
  isLoadingMore: boolean;
  onState: (state: FailureState) => void;
  onRetry: (failure: IngestFailureDto) => void;
  onMore: () => void;
}

export function FailuresTable({
  failures,
  state,
  queued,
  hasMore,
  isLoadingMore,
  onState,
  onRetry,
  onMore,
}: FailuresTableProps) {
  return (
    <section aria-labelledby="fail-heading" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="fail-heading" className="text-lg font-semibold">
          Failed items
        </h2>
        <div role="group" aria-label="Failure filter" className="flex gap-2">
          {FILTERS.map((filter) => (
            <Button
              key={filter.state}
              size="sm"
              variant={state === filter.state ? 'primary' : 'secondary'}
              aria-pressed={state === filter.state}
              onClick={() => onState(filter.state)}
            >
              {filter.label}
            </Button>
          ))}
        </div>
      </div>
      {failures.length === 0 ? (
        <p className="rounded-lg border border-border bg-surface-raised px-4 py-6 text-sm text-ink-muted">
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
            {failures.map((failure) => {
              const label = failure.publicationNumber ?? 'unknown notice';
              const isRetryable =
                RETRYABLE_STAGES.has(failure.stage) && failure.publicationNumber !== null;
              const isQueued = queued.has(failure.id);
              return (
                <TableRow key={failure.id}>
                  <TableCell className="font-mono text-ink">{label}</TableCell>
                  <TableCell className="capitalize">{failure.stage}</TableCell>
                  <TableCell>
                    {failure.error}
                    {failure.deadLettered ? (
                      <Badge variant="danger" className="ml-2">
                        Dead lettered
                      </Badge>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-right font-mono">{failure.attempts}</TableCell>
                  <TableCell>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!isRetryable || isQueued}
                      onClick={() => onRetry(failure)}
                    >
                      <RotateCw aria-hidden /> {isQueued ? 'Queued' : 'Retry'}
                      <span className="sr-only"> {label}</span>
                    </Button>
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
          Load more failures
        </Button>
      ) : null}
    </section>
  );
}

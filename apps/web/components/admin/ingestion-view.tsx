'use client';

import * as React from 'react';
import { RefreshCw } from 'lucide-react';
import type { IngestFailureDto } from '@noticelens/shared';
import { ErrorState } from '@/components/app/state/state-boundary';
import { BlockSkeleton } from '@/components/app/page-header';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { ingestionApi } from '@/lib/api/ingestion';
import { describeIngestionError } from '@/lib/api/ingestion-errors';
import { BackfillForm } from './ingestion/backfill-form';
import { FailuresTable } from './ingestion/failures-table';
import { HealthCard } from './ingestion/health-card';
import { PipelineCounts } from './ingestion/pipeline-counts';
import { RunsTable } from './ingestion/runs-table';
import { useIngestion } from './ingestion/use-ingestion';

export function IngestionView() {
  const { toast } = useToast();
  const data = useIngestion();
  const [queued, setQueued] = React.useState<ReadonlySet<string>>(new Set());

  const retry = async (failure: IngestFailureDto) => {
    try {
      await ingestionApi.retry(failure.id);
      setQueued((current) => new Set([...current, failure.id]));
      toast({
        title: 'Retry queued',
        description: failure.publicationNumber ?? failure.id,
        tone: 'success',
      });
    } catch (cause) {
      toast({ title: 'Retry failed', description: describeIngestionError(cause), tone: 'danger' });
    }
  };

  if (data.load.status === 'loading') {
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        <BlockSkeleton className="h-32" />
        <BlockSkeleton className="h-72" />
      </div>
    );
  }
  if (data.load.status === 'error') return <ErrorState onRetry={data.refresh} />;

  const { health, pipeline, runs, failures } = data.load;
  return (
    <div className="flex flex-col gap-8">
      <div className="flex justify-end">
        <Button variant="secondary" size="sm" onClick={data.refresh}>
          <RefreshCw aria-hidden /> Refresh
        </Button>
      </div>
      <HealthCard health={health} />
      <PipelineCounts counts={pipeline} />
      <RunsTable
        runs={runs.items}
        hasMore={runs.nextCursor !== null}
        isLoadingMore={data.isLoadingMore}
        onMore={() => void data.moreRuns()}
      />
      <FailuresTable
        failures={failures.items}
        state={data.failureState}
        queued={queued}
        hasMore={failures.nextCursor !== null}
        isLoadingMore={data.isLoadingMore}
        onState={data.setFailureState}
        onRetry={(failure) => void retry(failure)}
        onMore={() => void data.moreFailures()}
      />
      <BackfillForm onQueued={data.refresh} />
    </div>
  );
}

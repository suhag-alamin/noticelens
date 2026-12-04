'use client';

import * as React from 'react';
import type {
  IngestFailureDto,
  IngestHealthDto,
  IngestRunDto,
  Page,
  PipelineCountsDto,
} from '@noticelens/shared';
import { type FailureState, ingestionApi } from '@/lib/api/ingestion';

interface Loaded {
  health: IngestHealthDto;
  pipeline: PipelineCountsDto;
  runs: Page<IngestRunDto>;
  failures: Page<IngestFailureDto>;
}

export type IngestionLoad =
  { status: 'loading' } | { status: 'error' } | ({ status: 'ready' } & Loaded);

export interface IngestionData {
  load: IngestionLoad;
  failureState: FailureState;
  isLoadingMore: boolean;
  setFailureState: (state: FailureState) => void;
  refresh: () => void;
  moreRuns: () => Promise<void>;
  moreFailures: () => Promise<void>;
}

export function useIngestion(): IngestionData {
  const [load, setLoad] = React.useState<IngestionLoad>({ status: 'loading' });
  const [failureState, setFailureState] = React.useState<FailureState>('open');
  const [reloadKey, setReloadKey] = React.useState(0);
  const [isLoadingMore, setIsLoadingMore] = React.useState(false);

  React.useEffect(() => {
    let isCancelled = false;
    Promise.all([
      ingestionApi.health(),
      ingestionApi.pipeline(),
      ingestionApi.runs(),
      ingestionApi.failures(failureState),
    ])
      .then(([health, pipeline, runs, failures]) => {
        if (!isCancelled) setLoad({ status: 'ready', health, pipeline, runs, failures });
      })
      .catch(() => {
        if (!isCancelled) setLoad({ status: 'error' });
      });
    return () => {
      isCancelled = true;
    };
  }, [failureState, reloadKey]);

  const refresh = React.useCallback(() => {
    setLoad({ status: 'loading' });
    setReloadKey((key) => key + 1);
  }, []);

  const changeFailureState = React.useCallback((state: FailureState) => {
    setLoad({ status: 'loading' });
    setFailureState(state);
  }, []);

  const moreRuns = React.useCallback(async () => {
    if (load.status !== 'ready' || !load.runs.nextCursor) return;
    setIsLoadingMore(true);
    try {
      const next = await ingestionApi.runs(load.runs.nextCursor);
      setLoad({
        ...load,
        runs: { items: [...load.runs.items, ...next.items], nextCursor: next.nextCursor },
      });
    } finally {
      setIsLoadingMore(false);
    }
  }, [load]);

  const moreFailures = React.useCallback(async () => {
    if (load.status !== 'ready' || !load.failures.nextCursor) return;
    setIsLoadingMore(true);
    try {
      const next = await ingestionApi.failures(failureState, load.failures.nextCursor);
      setLoad({
        ...load,
        failures: { items: [...load.failures.items, ...next.items], nextCursor: next.nextCursor },
      });
    } finally {
      setIsLoadingMore(false);
    }
  }, [load, failureState]);

  return {
    load,
    failureState,
    isLoadingMore,
    setFailureState: changeFailureState,
    refresh,
    moreRuns,
    moreFailures,
  };
}

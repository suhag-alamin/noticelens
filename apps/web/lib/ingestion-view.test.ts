import { PIPELINE_STATES } from '@noticelens/shared';
import { describe, expect, it } from 'vitest';
import { describeIngestionError } from './api/ingestion-errors';
import { ApiClientError } from './api/client';
import {
  PIPELINE_STATE_LABEL,
  RUN_STATUS_BADGE,
  formatDuration,
  validateBackfillRange,
} from './ingestion-view';

describe('formatDuration', () => {
  it.each([
    [null, 'Running'],
    [0, 'under 1 s'],
    [999, 'under 1 s'],
    [1_000, '1 s'],
    [4_500, '5 s'],
    [59_400, '59 s'],
    [90_000, '1 min 30 s'],
    [120_000, '2 min'],
    [3_725_000, '62 min 5 s'],
  ])('formats %s as %s', (ms, expected) => {
    expect(formatDuration(ms)).toBe(expected);
  });
});

describe('RUN_STATUS_BADGE', () => {
  it('labels every run status', () => {
    expect(Object.keys(RUN_STATUS_BADGE).sort()).toEqual([
      'failed',
      'partial',
      'pending',
      'running',
      'succeeded',
    ]);
    expect(RUN_STATUS_BADGE.succeeded).toEqual({ label: 'Succeeded', variant: 'success' });
    expect(RUN_STATUS_BADGE.partial.variant).toBe('warning');
    expect(RUN_STATUS_BADGE.failed.variant).toBe('danger');
  });
});

describe('validateBackfillRange', () => {
  const today = '2026-12-03';

  it('accepts a valid range', () => {
    expect(validateBackfillRange('2026-11-01', '2026-11-03', today)).toBeUndefined();
    expect(validateBackfillRange('2026-12-03', '2026-12-03', today)).toBeUndefined();
  });

  it('asks for both dates', () => {
    expect(validateBackfillRange('', '2026-11-03', today)).toBe('Choose both dates.');
    expect(validateBackfillRange('2026-11-01', '', today)).toBe('Choose both dates.');
  });

  it('rejects a reversed range', () => {
    expect(validateBackfillRange('2026-11-05', '2026-11-03', today)).toBe(
      'The end date must not be before the start date.',
    );
  });

  it('rejects future dates', () => {
    expect(validateBackfillRange('2026-12-01', '2026-12-04', today)).toBe(
      'The end date cannot be in the future.',
    );
  });

  it('allows exactly 30 days and rejects 31', () => {
    expect(validateBackfillRange('2026-11-04', '2026-12-03', today)).toBeUndefined();
    expect(validateBackfillRange('2026-11-03', '2026-12-03', today)).toBe(
      'Backfill is limited to 30 days at a time.',
    );
  });
});

describe('describeIngestionError', () => {
  const failure = (status: number, code: string, message = 'server text') =>
    new ApiClientError(status, code, message);

  it('explains permission problems', () => {
    expect(describeIngestionError(failure(403, 'FORBIDDEN'))).toMatch(/platform admin/i);
    expect(describeIngestionError(failure(403, 'TWO_FACTOR_REQUIRED'))).toMatch(/two-factor/i);
  });

  it('passes through server messages for conflicts and validation errors', () => {
    expect(
      describeIngestionError(failure(409, 'CONFLICT_STALE', 'This failure is already resolved.')),
    ).toBe('This failure is already resolved.');
    expect(
      describeIngestionError(
        failure(422, 'VALIDATION_FAILED', 'A backfill cannot include future dates.'),
      ),
    ).toBe('A backfill cannot include future dates.');
  });

  it('falls back to a generic message', () => {
    expect(describeIngestionError(new Error('boom'))).toMatch(/try again/i);
    expect(describeIngestionError(failure(500, 'INTERNAL'))).toMatch(/try again/i);
  });
});

describe('PIPELINE_STATE_LABEL', () => {
  it('labels every pipeline state', () => {
    expect(Object.keys(PIPELINE_STATE_LABEL).sort()).toEqual([...PIPELINE_STATES].sort());
  });
});

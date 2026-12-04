import { PIPELINE_STATES, type PipelineState } from '@noticelens/shared';
import { describe, expect, it, vi } from 'vitest';
import { InvalidTransitionError, canTransition, transitionState } from './pipeline-state';

function fakeTx(current: PipelineState, updated = 1) {
  const findUniqueOrThrow = vi.fn().mockResolvedValue({ pipelineState: current });
  const updateMany = vi.fn().mockResolvedValue({ count: updated });
  return { tx: { tenderVersion: { findUniqueOrThrow, updateMany } } as never, updateMany };
}

describe('canTransition', () => {
  it('allows the forward path with optional summarize', () => {
    expect(canTransition('fetched', 'translated')).toBe(true);
    expect(canTransition('translated', 'embedded')).toBe(true);
    expect(canTransition('embedded', 'summarized')).toBe(true);
    expect(canTransition('embedded', 'matched')).toBe(true);
    expect(canTransition('summarized', 'matched')).toBe(true);
  });

  it('lets a failed version re-enter at fetched or translated', () => {
    expect(canTransition('failed', 'fetched')).toBe(true);
    expect(canTransition('failed', 'translated')).toBe(true);
  });

  it('rejects skipping stages and going backwards', () => {
    expect(canTransition('fetched', 'embedded')).toBe(false);
    expect(canTransition('translated', 'matched')).toBe(false);
    expect(canTransition('matched', 'embedded')).toBe(false);
    expect(canTransition('summarized', 'embedded')).toBe(false);
  });

  it('allows any working state to fail and failed only back to a retry entry point', () => {
    for (const state of PIPELINE_STATES) {
      if (state === 'failed') continue;
      expect(canTransition(state, 'failed')).toBe(true);
    }
    expect(canTransition('failed', 'embedded')).toBe(false);
    expect(canTransition('failed', 'matched')).toBe(false);
    expect(canTransition('failed', 'failed')).toBe(false);
  });
});

describe('transitionState', () => {
  it('writes the new state and clears failed_stage', async () => {
    const { tx, updateMany } = fakeTx('fetched');
    await transitionState(tx, 'v1', 'translated');
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'v1', pipelineState: 'fetched' },
      data: { pipelineState: 'translated', failedStage: null },
    });
  });

  it('records failed_stage when failing', async () => {
    const { tx, updateMany } = fakeTx('translated');
    await transitionState(tx, 'v1', 'failed', { failedStage: 'embed' });
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'v1', pipelineState: 'translated' },
      data: { pipelineState: 'failed', failedStage: 'embed' },
    });
  });

  it('throws on an invalid transition without writing', async () => {
    const { tx, updateMany } = fakeTx('fetched');
    await expect(transitionState(tx, 'v1', 'matched')).rejects.toBeInstanceOf(
      InvalidTransitionError,
    );
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('requires a failed stage when failing', async () => {
    const { tx } = fakeTx('fetched');
    await expect(transitionState(tx, 'v1', 'failed')).rejects.toThrow(/failedStage/);
  });

  it('throws when a concurrent writer changed the state', async () => {
    const { tx } = fakeTx('fetched', 0);
    await expect(transitionState(tx, 'v1', 'translated')).rejects.toBeInstanceOf(
      InvalidTransitionError,
    );
  });
});

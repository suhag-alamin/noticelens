import type { BoardItemDto } from '@noticelens/shared';
import { describe, expect, it } from 'vitest';
import { ApiClientError } from '@/lib/api/client';
import {
  activeMentionQuery,
  columnOf,
  conflictMessage,
  insertMention,
  moveRequest,
  placeItem,
} from './pipeline-board';

function item(id: string, stage: BoardItemDto['stage'], position: number, version = 1): BoardItemDto {
  return {
    id,
    tenderId: `t-${id}`,
    profileId: null,
    stage,
    position,
    version,
    assignee: null,
    title: id,
    buyerName: 'Buyer',
    deadline: '',
    score: null,
    decision: null,
    commentCount: 0,
  };
}

const board = [item('a', 'watching', 0), item('b', 'watching', 1), item('c', 'preparing', 0, 3)];
const ids = (items: readonly BoardItemDto[], stage: BoardItemDto['stage']) =>
  columnOf(items, stage).map((entry) => entry.id);

describe('placeItem', () => {
  it('moves a card to another column at an index', () => {
    const next = placeItem(board, 'a', { stage: 'preparing', index: 0 });

    expect(ids(next, 'preparing')).toEqual(['a', 'c']);
    expect(ids(next, 'watching')).toEqual(['b']);
  });

  it('bumps the moved card version so a quick second move is not stale', () => {
    const next = placeItem(board, 'a', { stage: 'preparing', index: 0 });

    expect(next.find((entry) => entry.id === 'a')?.version).toBe(2);
  });

  it('reorders inside a column and clamps the index', () => {
    expect(ids(placeItem(board, 'a', { stage: 'watching', index: 9 }), 'watching')).toEqual(['b', 'a']);
  });

  it('leaves the board alone for an unknown card', () => {
    expect(placeItem(board, 'zzz', { stage: 'won', index: 0 })).toEqual(board);
  });
});

describe('moveRequest', () => {
  it('sends neighbours and the card version', () => {
    expect(moveRequest(board, 'c', { stage: 'watching', index: 1 })).toEqual({
      version: 3,
      stage: 'watching',
      afterId: 'a',
      beforeId: 'b',
    });
  });

  it('uses null for the open end of a column', () => {
    expect(moveRequest(board, 'a', { stage: 'preparing', index: 1 })).toMatchObject({
      afterId: 'c',
      beforeId: null,
    });
  });

  it('returns null when the card stays where it is', () => {
    expect(moveRequest(board, 'b', { stage: 'watching', index: 1 })).toBeNull();
  });
});

describe('conflictMessage', () => {
  it('names who changed the card', () => {
    const error = new ApiClientError(409, 'CONFLICT_STALE', 'stale', undefined, undefined, { updatedBy: 'Ana' });

    expect(conflictMessage(error)).toBe('Ana moved this card a moment ago');
  });

  it('falls back when nobody is named and ignores other errors', () => {
    expect(conflictMessage(new ApiClientError(409, 'CONFLICT_STALE', 'stale'))).toBe(
      'Someone changed this card a moment ago',
    );
    expect(conflictMessage(new ApiClientError(500, 'INTERNAL', 'x'))).toBeNull();
    expect(conflictMessage(new Error('x'))).toBeNull();
  });
});

describe('mentions', () => {
  it('detects the handle being typed', () => {
    expect(activeMentionQuery('hi @an', 6)).toBe('an');
    expect(activeMentionQuery('hi there', 8)).toBeNull();
    expect(activeMentionQuery('mail a@b', 8)).toBeNull();
  });

  it('replaces the partial handle with the chosen one', () => {
    expect(insertMention('hi @an', 6, 'ana')).toEqual({ text: 'hi @ana ', caret: 8 });
  });
});

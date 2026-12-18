import {
  DB_PIPELINE_STAGES,
  type BoardItemDto,
  type DbPipelineStage,
  type PipelineMoveInput,
} from '@noticelens/shared';
import { ApiClientError } from '@/lib/api/client';

export interface Placement {
  stage: DbPipelineStage;
  index: number;
}

export function columnOf(items: readonly BoardItemDto[], stage: DbPipelineStage): BoardItemDto[] {
  return items.filter((item) => item.stage === stage).sort((a, b) => a.position - b.position);
}

export function groupByStage(
  items: readonly BoardItemDto[],
): Record<DbPipelineStage, BoardItemDto[]> {
  return Object.fromEntries(
    DB_PIPELINE_STAGES.map((stage) => [stage, columnOf(items, stage)]),
  ) as Record<DbPipelineStage, BoardItemDto[]>;
}

export function placeItem(
  items: readonly BoardItemDto[],
  itemId: string,
  placement: Placement,
): BoardItemDto[] {
  const moving = items.find((item) => item.id === itemId);
  if (!moving) return [...items];
  const rest = items.filter((item) => item.id !== itemId);
  const target = columnOf(rest, placement.stage);
  const at = Math.max(0, Math.min(placement.index, target.length));
  const ordered = [
    ...target.slice(0, at),
    { ...moving, stage: placement.stage, version: moving.version + 1 },
    ...target.slice(at),
  ].map((item, position) => ({ ...item, position }));
  return [...rest.filter((item) => item.stage !== placement.stage), ...ordered];
}

export function moveRequest(
  items: readonly BoardItemDto[],
  itemId: string,
  placement: Placement,
): PipelineMoveInput | null {
  const moving = items.find((item) => item.id === itemId);
  if (!moving) return null;
  const target = columnOf(
    items.filter((item) => item.id !== itemId),
    placement.stage,
  );
  const at = Math.max(0, Math.min(placement.index, target.length));
  const above = target[at - 1]?.id ?? null;
  const below = target[at]?.id ?? null;
  const isSameSpot =
    moving.stage === placement.stage &&
    columnOf(items, placement.stage).findIndex((item) => item.id === itemId) === at;
  if (isSameSpot) return null;
  return {
    version: moving.version,
    stage: placement.stage,
    afterId: above,
    beforeId: below,
  };
}

export function conflictMessage(error: unknown): string | null {
  if (!(error instanceof ApiClientError) || error.code !== 'CONFLICT_STALE') return null;
  const by = error.details?.['updatedBy'];
  return typeof by === 'string' && by.length > 0
    ? `${by} moved this card a moment ago`
    : 'Someone changed this card a moment ago';
}

export function insertMention(text: string, caret: number, handle: string): { text: string; caret: number } {
  const before = text.slice(0, caret);
  const start = before.search(/@[a-z0-9._-]*$/i);
  if (start < 0) return { text, caret };
  const inserted = `@${handle} `;
  return { text: `${before.slice(0, start)}${inserted}${text.slice(caret)}`, caret: start + inserted.length };
}

export function activeMentionQuery(text: string, caret: number): string | null {
  const match = /(^|\s)@([a-z0-9._-]*)$/i.exec(text.slice(0, caret));
  return match ? (match[2] ?? '').toLowerCase() : null;
}

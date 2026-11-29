'use client';

import * as React from 'react';
import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import Link from 'next/link';
import { GripVertical } from 'lucide-react';
import { PIPELINE_STAGES, type PipelineItemDto, type PipelineStage } from '@tenderlens/shared';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { DeadlineChip } from '@/components/tl/deadline-chip';
import { ScoreBadge } from '@/components/tl/score-badge';
import { useAppStore } from '@/components/app/app-store';
import { BlockSkeleton, PageHeader } from '@/components/app/page-header';
import { stageLabel } from '@/lib/format';
import { getFeedItem } from '@/lib/mock/matches';
import { getUser, USERS } from '@/lib/mock/pipeline';
import { daysUntil } from '@/lib/mock/util';
import { cn } from '@/lib/utils';

const ALL = 'all';

export function PipelineSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <BlockSkeleton className="h-10 w-64" />
      <div className="flex gap-3 overflow-hidden">
        {Array.from({ length: 4 }, (_, index) => (
          <BlockSkeleton key={index} className="h-96 w-72 shrink-0" />
        ))}
      </div>
    </div>
  );
}

function stageOf(
  itemId: UniqueIdentifier,
  items: readonly PipelineItemDto[],
): PipelineStage | null {
  const found = items.find((item) => item.id === itemId);
  if (found) return found.stage;
  return PIPELINE_STAGES.find((stage) => stage === itemId) ?? null;
}

interface CardProps {
  item: PipelineItemDto;
  onMove: (stage: PipelineStage) => void;
  isOverlay?: boolean;
}

function CardBody({ item, onMove, isOverlay = false }: CardProps) {
  const { state } = useAppStore();
  const feedItem = getFeedItem(item.tenderId, state.profileId);
  const assignee = getUser(item.assigneeId);
  if (!feedItem) return null;
  const { tender, match } = feedItem;
  return (
    <div
      className={cn(
        'flex flex-col gap-2 rounded-lg border border-border bg-card p-3',
        isOverlay && 'shadow-overlay',
      )}
    >
      <div className="flex items-start gap-2">
        <ScoreBadge score={match.score} className="size-9 text-sm" />
        <div className="min-w-0 flex-1">
          <Link
            href={`/app/tenders/${tender.id}`}
            className="block rounded-sm text-sm font-semibold hover:text-accent hover:underline"
          >
            {tender.title}
          </Link>
          <p className="truncate text-xs text-ink-muted">{tender.buyer.name}</p>
        </div>
      </div>
      <div className="flex items-center justify-between gap-2">
        <DeadlineChip daysLeft={daysUntil(tender.deadline)} />
        {assignee ? (
          <Avatar className="size-7" title={assignee.name}>
            <AvatarFallback className="text-xs">{assignee.initials}</AvatarFallback>
          </Avatar>
        ) : (
          <span className="text-xs text-ink-muted">Unassigned</span>
        )}
      </div>
      {isOverlay ? null : (
        <Select value={item.stage} onValueChange={(value) => onMove(value as PipelineStage)}>
          <SelectTrigger aria-label={`Move ${tender.title} to stage`} className="h-9 text-sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PIPELINE_STAGES.map((stage) => (
              <SelectItem key={stage} value={stage}>
                {stageLabel(stage)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}

function SortableCard({
  item,
  onMove,
}: {
  item: PipelineItemDto;
  onMove: (stage: PipelineStage) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id });
  const feedItem = getFeedItem(item.tenderId, 'p1');
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn('flex items-start gap-1', isDragging && 'opacity-40')}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        aria-label={`Drag ${feedItem?.tender.title ?? 'card'}. Press space to pick up, arrow keys to move, space to drop.`}
        className="mt-2 inline-flex h-11 w-8 shrink-0 cursor-grab touch-none items-center justify-center rounded text-ink-muted hover:bg-surface-sunken active:cursor-grabbing"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="size-4" aria-hidden />
      </button>
      <div className="min-w-0 flex-1">
        <CardBody item={item} onMove={onMove} />
      </div>
    </li>
  );
}

function Column({
  stage,
  items,
  onMove,
}: {
  stage: PipelineStage;
  items: readonly PipelineItemDto[];
  onMove: (itemId: string, stage: PipelineStage) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  return (
    <section
      aria-labelledby={`col-${stage}`}
      className={cn(
        'flex w-72 shrink-0 flex-col gap-2 rounded-lg bg-surface-sunken p-2',
        isOver && 'ring-2 ring-accent',
      )}
    >
      <h2
        id={`col-${stage}`}
        className="flex items-center justify-between px-2 pt-1 text-sm font-semibold"
      >
        {stageLabel(stage)}
        <span className="rounded-pill bg-surface-raised px-2 font-mono text-xs text-ink-muted">
          {items.length}
        </span>
      </h2>
      <SortableContext items={items.map((item) => item.id)} strategy={verticalListSortingStrategy}>
        <ul
          ref={setNodeRef}
          className="flex min-h-24 flex-col gap-2"
          aria-label={`${stageLabel(stage)} tenders`}
        >
          {items.map((item) => (
            <SortableCard key={item.id} item={item} onMove={(next) => onMove(item.id, next)} />
          ))}
          {items.length === 0 ? (
            <li className="px-2 py-6 text-center text-sm text-ink-muted">Drop a card here</li>
          ) : null}
        </ul>
      </SortableContext>
    </section>
  );
}

export function PipelineView() {
  const { state, moveItem } = useAppStore();
  const [assignee, setAssignee] = React.useState<string>(ALL);
  const [activeId, setActiveId] = React.useState<UniqueIdentifier | null>(null);
  const [announcement, setAnnouncement] = React.useState('');
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const visible = state.pipeline.filter(
    (item) =>
      assignee === ALL ||
      (assignee === 'none' ? item.assigneeId === null : item.assigneeId === assignee),
  );
  const byStage = (stage: PipelineStage) =>
    visible.filter((item) => item.stage === stage).sort((a, b) => a.position - b.position);
  const activeItem = state.pipeline.find((item) => item.id === activeId) ?? null;

  const handleMove = (itemId: string, stage: PipelineStage) => {
    const target = state.pipeline.filter((item) => item.stage === stage && item.id !== itemId);
    moveItem(itemId, stage, target.length);
    const title =
      getFeedItem(
        state.pipeline.find((item) => item.id === itemId)?.tenderId ?? '',
        state.profileId,
      )?.tender.title ?? 'Card';
    setAnnouncement(`${title} moved to ${stageLabel(stage)}.`);
  };

  const onDragStart = (event: DragStartEvent) => setActiveId(event.active.id);

  const onDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    if (!over) return;
    const from = stageOf(active.id, state.pipeline);
    const to = stageOf(over.id, state.pipeline);
    if (!from || !to || from === to) return;
    const overIndex = state.pipeline
      .filter((item) => item.stage === to)
      .findIndex((item) => item.id === over.id);
    moveItem(String(active.id), to, overIndex < 0 ? Number.MAX_SAFE_INTEGER : overIndex);
  };

  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);
    if (!over) return;
    const to = stageOf(over.id, state.pipeline);
    if (!to) return;
    const column = state.pipeline
      .filter((item) => item.stage === to)
      .sort((a, b) => a.position - b.position);
    const overIndex = column.findIndex((item) => item.id === over.id);
    const activeIndex = column.findIndex((item) => item.id === active.id);
    if (overIndex >= 0 && overIndex !== activeIndex) moveItem(String(active.id), to, overIndex);
    const title =
      getFeedItem(
        state.pipeline.find((item) => item.id === active.id)?.tenderId ?? '',
        state.profileId,
      )?.tender.title ?? 'Card';
    setAnnouncement(`${title} dropped in ${stageLabel(to)}.`);
  };

  return (
    <div>
      <PageHeader
        title="Pipeline"
        description="Drag cards between stages, or use the stage menu on each card."
        actions={
          <div className="flex items-center gap-2">
            <span id="assignee-filter" className="text-sm text-ink-muted">
              Assignee
            </span>
            <Select value={assignee} onValueChange={setAssignee}>
              <SelectTrigger aria-labelledby="assignee-filter" className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Everyone</SelectItem>
                <SelectItem value="none">Unassigned</SelectItem>
                {USERS.map((user) => (
                  <SelectItem key={user.id} value={user.id}>
                    {user.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        }
      />
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={() => setActiveId(null)}
      >
        <div
          role="region"
          aria-label="Pipeline board"
          tabIndex={0}
          className="relative -mx-4 flex gap-3 overflow-x-auto px-4 pb-4 sm:mx-0 sm:px-0"
        >
          {PIPELINE_STAGES.map((stage) => (
            <Column key={stage} stage={stage} items={byStage(stage)} onMove={handleMove} />
          ))}
        </div>
        <DragOverlay>
          {activeItem ? <CardBody item={activeItem} onMove={() => undefined} isOverlay /> : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}

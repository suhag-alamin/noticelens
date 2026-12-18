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
import { DB_PIPELINE_STAGES, type BoardItemDto, type DbPipelineStage } from '@noticelens/shared';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { DeadlineChip } from '@/components/tl/deadline-chip';
import { ScoreBadge } from '@/components/tl/score-badge';
import { BlockSkeleton, PageHeader } from '@/components/app/page-header';
import { ErrorState } from '@/components/app/state/state-boundary';
import { daysLeft } from '@/lib/detail-view';
import { stageLabel } from '@/lib/format';
import { columnOf, placeItem } from '@/lib/pipeline-board';
import { cn } from '@/lib/utils';
import { useMembers } from './use-members';
import { isPlanBlocked, useBoardActions, usePipelineBoard } from './use-pipeline';

const ALL = 'all';
const NONE = 'none';
const END = Number.MAX_SAFE_INTEGER;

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
  id: UniqueIdentifier,
  items: readonly BoardItemDto[],
): DbPipelineStage | null {
  const found = items.find((item) => item.id === id);
  if (found) return found.stage;
  return DB_PIPELINE_STAGES.find((stage) => stage === id) ?? null;
}

interface CardProps {
  item: BoardItemDto;
  onMove: (stage: DbPipelineStage) => void;
  isOverlay?: boolean;
}

function CardBody({ item, onMove, isOverlay = false }: CardProps) {
  return (
    <div
      className={cn(
        'flex flex-col gap-2 rounded-lg border border-border bg-card p-3',
        isOverlay && 'shadow-overlay',
      )}
    >
      <div className="flex items-start gap-2">
        {item.score === null ? null : <ScoreBadge score={item.score} className="size-9 text-sm" />}
        <div className="min-w-0 flex-1">
          <Link
            href={`/app/tenders/${item.tenderId}`}
            className="block rounded-sm text-sm font-semibold hover:text-accent hover:underline"
          >
            {item.title}
          </Link>
          <p className="truncate text-xs text-ink-muted">{item.buyerName}</p>
        </div>
      </div>
      <div className="flex items-center justify-between gap-2">
        {item.deadline ? <DeadlineChip daysLeft={daysLeft(item.deadline)} /> : <span />}
        {item.assignee ? (
          <Avatar className="size-7" title={item.assignee.name}>
            <AvatarFallback className="text-xs">{item.assignee.initials}</AvatarFallback>
          </Avatar>
        ) : (
          <span className="text-xs text-ink-muted">Unassigned</span>
        )}
      </div>
      {isOverlay ? null : (
        <Select value={item.stage} onValueChange={(value) => onMove(value as DbPipelineStage)}>
          <SelectTrigger aria-label={`Move ${item.title} to stage`} className="h-9 text-sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {DB_PIPELINE_STAGES.map((stage) => (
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

function SortableCard({ item, onMove }: CardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn('flex items-start gap-1', isDragging && 'opacity-40')}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        aria-label={`Drag ${item.title}. Press space to pick up, arrow keys to move, space to drop.`}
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
  stage: DbPipelineStage;
  items: readonly BoardItemDto[];
  onMove: (itemId: string, stage: DbPipelineStage) => void;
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

function UpgradeState() {
  return (
    <EmptyState
      title="Pipeline is part of Pro"
      description="Track tenders from watching to won, assign them and discuss them with your team."
      action={
        <Button asChild>
          <Link href="/app/settings/billing">View plans</Link>
        </Button>
      }
    />
  );
}

export function PipelineView() {
  const query = usePipelineBoard();
  const members = useMembers();
  const { place } = useBoardActions();
  const [assignee, setAssignee] = React.useState<string>(ALL);
  const [draft, setDraft] = React.useState<readonly BoardItemDto[] | null>(null);
  const [activeId, setActiveId] = React.useState<UniqueIdentifier | null>(null);
  const [announcement, setAnnouncement] = React.useState('');
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  if (query.isPending) return <PipelineSkeleton />;
  if (isPlanBlocked(query.error)) return <UpgradeState />;
  if (query.isError) return <ErrorState onRetry={() => void query.refetch()} />;

  const source = draft ?? query.data;
  const visible = source.filter(
    (item) =>
      assignee === ALL ||
      (assignee === NONE ? item.assignee === null : item.assignee?.id === assignee),
  );
  const activeItem = source.find((item) => item.id === activeId) ?? null;
  const titleOf = (id: UniqueIdentifier) => source.find((item) => item.id === id)?.title ?? 'Card';

  const handleMove = (itemId: string, stage: DbPipelineStage) => {
    place(itemId, { stage, index: END });
    setAnnouncement(`${titleOf(itemId)} moved to ${stageLabel(stage)}.`);
  };

  const onDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id);
    setDraft(query.data);
  };

  const onDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    if (!over || !draft) return;
    const from = stageOf(active.id, draft);
    const to = stageOf(over.id, draft);
    if (!from || !to || from === to) return;
    const overIndex = columnOf(draft, to).findIndex((item) => item.id === over.id);
    setDraft(placeItem(draft, String(active.id), { stage: to, index: overIndex < 0 ? END : overIndex }));
  };

  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    const working = draft ?? query.data;
    setActiveId(null);
    setDraft(null);
    if (!over) return;
    const to = stageOf(over.id, working);
    if (!to) return;
    const column = columnOf(working, to);
    const overIndex = column.findIndex((item) => item.id === over.id);
    const activeIndex = column.findIndex((item) => item.id === active.id);
    const index = overIndex >= 0 ? overIndex : activeIndex >= 0 ? activeIndex : END;
    place(String(active.id), { stage: to, index });
    setAnnouncement(`${titleOf(active.id)} dropped in ${stageLabel(to)}.`);
  };

  const onDragCancel = () => {
    setActiveId(null);
    setDraft(null);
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
                <SelectItem value={NONE}>Unassigned</SelectItem>
                {(members.data ?? []).map((member) => (
                  <SelectItem key={member.id} value={member.id}>
                    {member.name}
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
      {query.data.length === 0 ? (
        <EmptyState
          title="Nothing in your pipeline yet"
          description="Save a tender from the feed to start tracking it here."
          action={
            <Button asChild>
              <Link href="/app/tenders">Browse tenders</Link>
            </Button>
          }
        />
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={onDragStart}
          onDragOver={onDragOver}
          onDragEnd={onDragEnd}
          onDragCancel={onDragCancel}
        >
          <div
            role="region"
            aria-label="Pipeline board"
            tabIndex={0}
            className="relative -mx-4 flex gap-3 overflow-x-auto px-4 pb-4 sm:mx-0 sm:px-0"
          >
            {DB_PIPELINE_STAGES.map((stage) => (
              <Column key={stage} stage={stage} items={columnOf(visible, stage)} onMove={handleMove} />
            ))}
          </div>
          <DragOverlay>
            {activeItem ? <CardBody item={activeItem} onMove={() => undefined} isOverlay /> : null}
          </DragOverlay>
        </DndContext>
      )}
    </div>
  );
}

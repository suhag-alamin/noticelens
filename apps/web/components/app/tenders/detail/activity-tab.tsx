'use client';

import * as React from 'react';
import Link from 'next/link';
import { handleOf } from '@noticelens/shared';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useActivity, useAddComment } from '@/components/app/pipeline/use-activity';
import { useMembers } from '@/components/app/pipeline/use-members';
import { useBoardActions, usePipelineBoard } from '@/components/app/pipeline/use-pipeline';
import { BlockSkeleton } from '@/components/app/page-header';
import { ErrorState } from '@/components/app/state/state-boundary';
import { describeActivity } from '@/lib/activity-text';
import { formatRelative } from '@/lib/format';
import { activeMentionQuery, insertMention } from '@/lib/pipeline-board';

const UNASSIGNED = 'none';
const MAX_SUGGESTIONS = 5;

interface ActivityTabProps {
  itemId: string | null;
  canWrite: boolean;
}

export function ActivityTab({ itemId, canWrite }: ActivityTabProps) {
  if (!itemId) {
    return (
      <p className="rounded-lg border border-border bg-card p-5 text-sm text-ink-muted">
        Save this tender to the pipeline to assign it and discuss it with your team.
      </p>
    );
  }
  return <ActivityBody itemId={itemId} canWrite={canWrite} />;
}

function AssigneePicker({ itemId, canWrite }: ActivityTabProps & { itemId: string }) {
  const board = usePipelineBoard();
  const members = useMembers();
  const { assign, isMoving } = useBoardActions();
  const item = board.data?.find((entry) => entry.id === itemId);
  if (!item) return null;
  return (
    <div className="flex items-center gap-2">
      <span id="assignee-label" className="text-sm text-ink-muted">
        Assignee
      </span>
      <Select
        value={item.assignee?.id ?? UNASSIGNED}
        onValueChange={(value) => assign(itemId, value === UNASSIGNED ? null : value)}
        disabled={!canWrite || isMoving}
      >
        <SelectTrigger aria-labelledby="assignee-label" className="w-56">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={UNASSIGNED}>Unassigned</SelectItem>
          {(members.data ?? []).map((member) => (
            <SelectItem key={member.id} value={member.id}>
              {member.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Link href="/app/pipeline" className="text-sm text-accent hover:underline">
        Open board
      </Link>
    </div>
  );
}

function CommentForm({ itemId }: { itemId: string }) {
  const members = useMembers();
  const add = useAddComment(itemId);
  const [text, setText] = React.useState('');
  const [caret, setCaret] = React.useState(0);
  const query = activeMentionQuery(text, caret);
  const suggestions =
    query === null
      ? []
      : (members.data ?? [])
          .filter((member) => handleOf(member.email).startsWith(query))
          .slice(0, MAX_SUGGESTIONS);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const body = text.trim();
    if (!body) return;
    add.mutate(body, { onSuccess: () => setText('') });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <label htmlFor="comment-body" className="text-sm font-medium">
        Add a comment
      </label>
      <Textarea
        id="comment-body"
        value={text}
        maxLength={5000}
        placeholder="Write a comment. Type @ to mention a teammate."
        onChange={(event) => {
          setText(event.target.value);
          setCaret(event.target.selectionStart);
        }}
        onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
      />
      {suggestions.length > 0 ? (
        <ul aria-label="Mention suggestions" className="rounded-lg border border-border bg-card">
          {suggestions.map((member) => (
            <li key={member.id}>
              <button
                type="button"
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-surface-sunken"
                onClick={() => {
                  const next = insertMention(text, caret, handleOf(member.email));
                  setText(next.text);
                  setCaret(next.caret);
                }}
              >
                <span className="font-medium">{member.name}</span>
                <span className="text-ink-muted">@{handleOf(member.email)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div>
        <Button type="submit" disabled={add.isPending || text.trim().length === 0}>
          Comment
        </Button>
      </div>
    </form>
  );
}

function ActivityBody({ itemId, canWrite }: { itemId: string; canWrite: boolean }) {
  const activity = useActivity(itemId);
  const now = new Date();
  if (activity.isPending) return <BlockSkeleton className="h-64" />;
  if (activity.isError) return <ErrorState onRetry={() => void activity.refetch()} />;
  return (
    <div className="flex flex-col gap-5 rounded-lg border border-border bg-card p-5">
      <AssigneePicker itemId={itemId} canWrite={canWrite} />
      <ol aria-label="Activity" className="flex flex-col gap-4">
        {activity.data.map((event) => (
          <li key={event.id} className="flex gap-3">
            <Avatar className="size-8 shrink-0" title={event.actor.name}>
              <AvatarFallback className="text-xs">{event.actor.initials}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <p className="text-sm">
                <span className="font-medium">{event.actor.name}</span>{' '}
                <span className="text-ink-muted">{describeActivity(event)}</span>
              </p>
              {event.body ? (
                <p className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-surface-sunken px-3 py-2 text-base">
                  {event.body}
                </p>
              ) : null}
              <p className="text-xs text-ink-muted">{formatRelative(event.at, now)}</p>
            </div>
          </li>
        ))}
      </ol>
      {canWrite ? <CommentForm itemId={itemId} /> : null}
    </div>
  );
}

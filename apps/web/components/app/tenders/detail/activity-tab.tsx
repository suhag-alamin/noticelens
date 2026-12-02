'use client';

import * as React from 'react';
import type { CommentDto } from '@noticelens/shared';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAppStore } from '@/components/app/app-store';
import { formatRelative } from '@/lib/format';
import { CURRENT_USER, getActivity, getComments } from '@/lib/mock/pipeline';
import { MOCK_NOW } from '@/lib/mock/util';

export function ActivityTab({ tenderId }: { tenderId: string }) {
  const { state } = useAppStore();
  const isSaved = state.pipeline.some((entry) => entry.tenderId === tenderId);
  const [comments, setComments] = React.useState<readonly CommentDto[]>(() =>
    isSaved ? getComments(tenderId) : [],
  );
  const [draft, setDraft] = React.useState('');
  const events = isSaved ? getActivity(tenderId) : [];

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body) return;
    setComments((current) => [
      { id: `new-${current.length}`, author: CURRENT_USER, body, at: MOCK_NOW.toISOString() },
      ...current,
    ]);
    setDraft('');
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section
        aria-labelledby="comments-heading"
        className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4"
      >
        <h2 id="comments-heading" className="text-lg font-semibold">
          Notes and comments
        </h2>
        <form onSubmit={submit} className="flex flex-col gap-2">
          <Label htmlFor="comment">Add a note</Label>
          <Textarea
            id="comment"
            rows={3}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Write a note. Use @name to mention a teammate."
          />
          <Button type="submit" size="sm" className="self-start" disabled={draft.trim() === ''}>
            Post note
          </Button>
        </form>
        {comments.length === 0 ? (
          <p className="text-sm text-ink-muted">
            No notes yet. Save this tender to the pipeline to start a team thread.
          </p>
        ) : (
          <ul className="flex flex-col gap-4">
            {comments.map((comment) => (
              <li key={comment.id} className="flex gap-3">
                <Avatar>
                  <AvatarFallback>{comment.author.initials}</AvatarFallback>
                </Avatar>
                <div>
                  <p className="text-sm">
                    <span className="font-medium">{comment.author.name}</span>{' '}
                    <span className="text-ink-muted">{formatRelative(comment.at)}</span>
                  </p>
                  <p className="text-base">{comment.body}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section
        aria-labelledby="history-heading"
        className="rounded-lg border border-border bg-card p-4"
      >
        <h2 id="history-heading" className="mb-4 text-lg font-semibold">
          History
        </h2>
        {events.length === 0 ? (
          <p className="text-sm text-ink-muted">
            Stage changes, assignments and decisions show up here.
          </p>
        ) : (
          <ol className="flex flex-col gap-3">
            {events.map((event) => (
              <li key={event.id} className="text-sm">
                <span className="font-medium">{event.actor.name}</span>{' '}
                <span className="text-ink-muted">{event.text}</span>
                <span className="block text-xs text-ink-muted">{formatRelative(event.at)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

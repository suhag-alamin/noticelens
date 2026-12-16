'use client';

import * as React from 'react';
import Link from 'next/link';
import { ExternalLink, Send, Square } from 'lucide-react';
import {
  CHAT_MESSAGE_MAX_CHARS,
  suggestedQuestions,
  type TenderDetailDto,
} from '@noticelens/shared';
import { Button, buttonVariants } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { AIBadge } from '@/components/tl';
import { CitationChip } from '@/components/tl/citation-chip';
import { PlanLimitBanner } from '@/components/app/state/state-boundary';
import { splitAnswer, type ChatItem } from '@/lib/chat-state';
import { cn } from '@/lib/utils';
import type { useChat } from './use-chat';

interface AskTabProps {
  detail: TenderDetailDto;
  chat: ReturnType<typeof useChat>;
  canAsk: boolean;
  onOpenPassage: (passageId: string) => void;
}

function Answer({
  item,
  onOpenPassage,
  tedUrl,
}: {
  item: ChatItem;
  onOpenPassage: (id: string) => void;
  tedUrl: string;
}) {
  const isFinal = item.status !== 'streaming';
  if (item.failure) {
    if (item.failure.kind === 'plan_limit')
      return <PlanLimitBanner message={item.failure.message} />;
    return (
      <p
        role="alert"
        className="rounded-lg border border-danger/40 bg-surface-sunken px-4 py-3 text-sm"
      >
        {item.failure.message}
        {item.failure.retryAfterSeconds
          ? ` Try again in ${item.failure.retryAfterSeconds} seconds.`
          : ''}
      </p>
    );
  }
  if (item.refused) {
    return (
      <div className="rounded-lg border border-dashed border-border-strong bg-surface-sunken px-4 py-3 text-sm">
        <p>The notice does not say.</p>
        <a
          href={tedUrl}
          target="_blank"
          rel="noreferrer noopener"
          className="mt-1 inline-flex items-center gap-1 text-accent underline underline-offset-4"
        >
          Check the documents on TED <ExternalLink className="size-3.5" aria-hidden />
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      </div>
    );
  }
  if (item.text === '') return <p className="text-sm text-ink-muted">Reading the notice...</p>;
  return (
    <div>
      <p className="whitespace-pre-wrap text-base">
        {splitAnswer(item.text, item.citations, isFinal).map((segment, index) =>
          segment.kind === 'text' ? (
            <React.Fragment key={index}>{segment.text}</React.Fragment>
          ) : (
            <CitationChip
              key={index}
              index={segment.citation.n}
              href={`#${segment.citation.passageId}`}
              title={segment.citation.quote}
              onClick={(event) => {
                event.preventDefault();
                onOpenPassage(segment.citation.passageId);
              }}
            />
          ),
        )}
      </p>
      {item.status === 'stopped' ? <p className="mt-1 text-xs text-ink-muted">Stopped.</p> : null}
    </div>
  );
}

export function AskTab({ detail, chat, canAsk, onOpenPassage }: AskTabProps) {
  const [draft, setDraft] = React.useState('');
  const { tender } = detail;
  const suggestions = React.useMemo(
    () =>
      suggestedQuestions({
        duration: tender.duration,
        awardCriteria: tender.awardCriteria,
        keyDates: detail.keyDates,
        eligibility: detail.eligibility,
      }),
    [tender.duration, tender.awardCriteria, detail.keyDates, detail.eligibility],
  );
  const trimmed = draft.trim();

  const submit = (message: string) => {
    if (!canAsk || chat.isStreaming || message.trim() === '') return;
    setDraft('');
    void chat.send(message.trim());
  };

  return (
    <section aria-labelledby="ask-heading" className="rounded-lg border border-border bg-card p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="ask-heading" className="text-lg font-semibold">
          Ask this tender
        </h2>
        <AIBadge label="AI answers, cited from the notice" />
      </div>
      {chat.items.length === 0 ? (
        <div>
          <p className="text-sm text-ink-muted">
            Answers come only from this notice. If the notice does not say, the assistant says so.
          </p>
          {canAsk ? (
            <ul className="mt-3 flex flex-wrap gap-2" aria-label="Suggested questions">
              {suggestions.map((question) => (
                <li key={question}>
                  <button
                    type="button"
                    onClick={() => submit(question)}
                    className="rounded-pill border border-border bg-surface-raised px-3 py-1.5 text-sm hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    {question}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : (
        <ol className="flex max-h-[34rem] flex-col gap-4 overflow-y-auto" aria-live="polite">
          {chat.items.map((item) => (
            <li
              key={item.key}
              className={cn(
                'max-w-[48rem] rounded-lg px-4 py-3',
                item.role === 'user'
                  ? 'self-end bg-accent-soft text-ink'
                  : 'self-start bg-surface-raised',
              )}
            >
              <span className="sr-only">{item.role === 'user' ? 'You asked' : 'Answer'}</span>
              {item.role === 'user' ? (
                <p className="whitespace-pre-wrap text-base">{item.text}</p>
              ) : (
                <Answer item={item} onOpenPassage={onOpenPassage} tedUrl={tender.tedUrl} />
              )}
            </li>
          ))}
        </ol>
      )}
      {canAsk ? (
        <form
          className="mt-4 flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            submit(draft);
          }}
        >
          <Label htmlFor="ask-input">Your question</Label>
          <Textarea
            id="ask-input"
            value={draft}
            maxLength={CHAT_MESSAGE_MAX_CHARS}
            className="min-h-20"
            placeholder="For example: how are bids scored?"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                submit(draft);
              }
            }}
          />
          <div className="flex justify-end gap-2">
            {chat.isStreaming ? (
              <Button type="button" variant="secondary" onClick={chat.stop}>
                <Square aria-hidden /> Stop
              </Button>
            ) : null}
            <Button type="submit" disabled={chat.isStreaming || trimmed === ''}>
              <Send aria-hidden /> Ask
            </Button>
          </div>
        </form>
      ) : (
        <p className="mt-4 text-sm text-ink-muted">
          Viewers can read answers but not ask questions.{' '}
          <Link href="/app/settings/members" className={buttonVariants({ variant: 'link' })}>
            Ask an admin for member access
          </Link>
        </p>
      )}
    </section>
  );
}

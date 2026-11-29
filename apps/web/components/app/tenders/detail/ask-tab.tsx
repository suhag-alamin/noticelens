'use client';

import * as React from 'react';
import { Send, Square } from 'lucide-react';
import type { ChatMessageDto, Passage, TenderDto } from '@tenderlens/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AIBadge } from '@/components/tl';
import { CitationChip } from '@/components/tl/citation-chip';
import { PartialNotice, useIsPartial } from '@/components/app/state/state-boundary';
import { answerFor, buildChatScript, SUGGESTED_QUESTIONS } from '@/lib/mock/chat';
import { cn } from '@/lib/utils';

const STREAM_INTERVAL_MS = 24;
const STREAM_CHUNK = 3;

interface AskTabProps {
  tender: TenderDto;
  passages: readonly Passage[];
  highlightedId: string | null;
  onHighlight: (passageId: string) => void;
}

function renderWithCitations(
  text: string,
  message: ChatMessageDto,
  onHighlight: (passageId: string) => void,
): React.ReactNode[] {
  return text.split(/(\[\d+\])/g).map((part, index) => {
    const match = /^\[(\d+)\]$/.exec(part);
    if (!match) return <React.Fragment key={index}>{part}</React.Fragment>;
    const n = Number(match[1]);
    const citation = message.citations.find((entry) => entry.n === n);
    if (!citation) return <React.Fragment key={index}>{part}</React.Fragment>;
    return (
      <CitationChip
        key={index}
        index={n}
        href={`#${citation.passageId}`}
        onClick={(event) => {
          event.preventDefault();
          onHighlight(citation.passageId);
        }}
      />
    );
  });
}

export function AskTab({ tender, passages, highlightedId, onHighlight }: AskTabProps) {
  const isPartial = useIsPartial();
  const script = React.useMemo(() => buildChatScript(passages), [passages]);
  const [messages, setMessages] = React.useState<readonly ChatMessageDto[]>([]);
  const [draft, setDraft] = React.useState('');
  const [streaming, setStreaming] = React.useState<{ id: string; shown: number } | null>(null);
  const timer = React.useRef<number | null>(null);
  const counter = React.useRef(0);
  const logRef = React.useRef<HTMLDivElement | null>(null);

  const stop = React.useCallback(() => {
    if (timer.current !== null) window.clearInterval(timer.current);
    timer.current = null;
    setStreaming(null);
  }, []);

  React.useEffect(() => stop, [stop]);

  React.useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [messages, streaming]);

  const ask = (question: string) => {
    const trimmed = question.trim();
    if (!trimmed || streaming) return;
    const entry = answerFor(trimmed, script);
    counter.current += 1;
    const userMessage: ChatMessageDto = {
      id: `u${counter.current}`,
      role: 'user',
      text: trimmed,
      citations: [],
      refused: false,
    };
    const assistantId = `a${counter.current}`;
    const assistant: ChatMessageDto = {
      id: assistantId,
      role: 'assistant',
      text: entry.answer,
      citations: entry.citations,
      refused: entry.refused,
    };
    setMessages((current) => [...current, userMessage, assistant]);
    setDraft('');
    const isReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (isReduced) return;
    setStreaming({ id: assistantId, shown: 0 });
    timer.current = window.setInterval(() => {
      setStreaming((current) => {
        if (!current) return current;
        const next = current.shown + STREAM_CHUNK;
        if (next >= entry.answer.length) {
          if (timer.current !== null) window.clearInterval(timer.current);
          timer.current = null;
          return null;
        }
        return { ...current, shown: next };
      });
    }, STREAM_INTERVAL_MS);
  };

  if (isPartial || tender.aiStatus === 'pending') {
    return <PartialNotice>Ask is available once the notice has been processed</PartialNotice>;
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
      <section
        aria-labelledby="ask-heading"
        className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="ask-heading" className="text-lg font-semibold">
            Ask this tender
          </h2>
          <AIBadge label="AI answers from this notice only" />
        </div>
        <div
          ref={logRef}
          role="region"
          aria-live="polite"
          aria-label="Conversation"
          tabIndex={0}
          className="flex max-h-[28rem] min-h-48 flex-col gap-3 overflow-y-auto rounded bg-surface-sunken p-3"
        >
          {messages.length === 0 ? (
            <p className="text-sm text-ink-muted">
              Ask about requirements, dates or award criteria. Every answer cites the passage it
              came from.
            </p>
          ) : null}
          {messages.map((message) => {
            const isStreaming = streaming?.id === message.id;
            const text = isStreaming ? message.text.slice(0, streaming.shown) : message.text;
            return message.role === 'user' ? (
              <p
                key={message.id}
                className="max-w-[85%] self-end rounded-lg bg-ink px-4 py-2 text-base text-surface-raised"
              >
                {message.text}
              </p>
            ) : (
              <div
                key={message.id}
                className={cn(
                  'max-w-[90%] self-start rounded-lg px-4 py-2 text-base',
                  message.refused
                    ? 'border border-dashed border-border-strong bg-surface-raised'
                    : 'bg-surface-raised',
                )}
              >
                {message.refused ? (
                  <p className="mb-1 text-xs font-semibold text-warning">Not in this notice</p>
                ) : null}
                <p>{renderWithCitations(text, message, onHighlight)}</p>
              </div>
            );
          })}
        </div>
        <div>
          <p className="mb-2 text-sm font-medium">Suggested questions</p>
          <ul className="flex flex-wrap gap-2">
            {SUGGESTED_QUESTIONS.map((question) => (
              <li key={question}>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={streaming !== null}
                  onClick={() => ask(question)}
                >
                  {question}
                </Button>
              </li>
            ))}
          </ul>
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            ask(draft);
          }}
          className="flex gap-2"
        >
          <Input
            aria-label="Your question"
            placeholder="Ask about this notice"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          {streaming ? (
            <Button type="button" variant="secondary" onClick={stop}>
              <Square aria-hidden /> Stop
            </Button>
          ) : (
            <Button type="submit" disabled={draft.trim() === ''}>
              <Send aria-hidden /> Ask
            </Button>
          )}
        </form>
      </section>
      <PassagePanel passages={passages} highlightedId={highlightedId} />
    </div>
  );
}

function PassagePanel({
  passages,
  highlightedId,
}: {
  passages: readonly Passage[];
  highlightedId: string | null;
}) {
  const refs = React.useRef<Record<string, HTMLElement | null>>({});
  React.useEffect(() => {
    if (!highlightedId) return;
    refs.current[highlightedId]?.scrollIntoView({ block: 'nearest' });
  }, [highlightedId]);

  return (
    <aside
      aria-labelledby="passages-heading"
      className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4"
    >
      <h2 id="passages-heading" className="text-lg font-semibold">
        Notice passages
      </h2>
      <div className="flex max-h-[34rem] flex-col gap-3 overflow-y-auto">
        {passages.map((passage) => {
          const isActive = passage.id === highlightedId;
          return (
            <section
              key={passage.id}
              id={passage.id}
              ref={(node) => {
                refs.current[passage.id] = node;
              }}
              aria-current={isActive ? 'true' : undefined}
              className={cn(
                'rounded-lg border p-3 text-sm',
                isActive ? 'border-warning bg-highlight' : 'border-border bg-surface-raised',
              )}
            >
              <h3 className="font-semibold">{passage.section}</h3>
              <p lang="und" className="mt-1">
                {passage.original}
              </p>
              <p className="mt-2 text-ink-muted">
                <span className="font-medium">English: </span>
                {passage.translation}
              </p>
            </section>
          );
        })}
      </div>
    </aside>
  );
}

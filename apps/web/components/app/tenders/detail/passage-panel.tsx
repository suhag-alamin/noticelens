'use client';

import * as React from 'react';
import type { DetailPassageDto } from '@noticelens/shared';
import { cn } from '@/lib/utils';

interface PassagePanelProps {
  passages: readonly DetailPassageDto[];
  originalText: string | null;
  isOriginal: boolean;
  highlightedId: string | null;
}

export function PassagePanel({
  passages,
  originalText,
  isOriginal,
  highlightedId,
}: PassagePanelProps) {
  const refs = React.useRef<Record<string, HTMLElement | null>>({});

  React.useEffect(() => {
    if (!highlightedId) return;
    const node = refs.current[highlightedId];
    if (!node) return;
    const isReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    node.scrollIntoView({ block: 'center', behavior: isReduced ? 'auto' : 'smooth' });
    node.focus({ preventScroll: true });
  }, [highlightedId]);

  return (
    <section
      aria-labelledby="passages-heading"
      className="rounded-lg border border-border bg-card p-5"
    >
      <h2 id="passages-heading" className="mb-3 text-lg font-semibold">
        Notice text
      </h2>
      {isOriginal && originalText ? (
        <p className="max-h-[34rem] overflow-y-auto whitespace-pre-wrap text-sm">{originalText}</p>
      ) : passages.length === 0 ? (
        <p className="text-sm text-ink-muted">The notice text is not available yet.</p>
      ) : (
        <div className="flex max-h-[34rem] flex-col gap-3 overflow-y-auto">
          {passages.map((passage) => {
            const isActive = passage.id === highlightedId;
            return (
              <article
                key={passage.id}
                id={passage.id}
                tabIndex={-1}
                ref={(node) => {
                  refs.current[passage.id] = node;
                }}
                aria-current={isActive ? 'true' : undefined}
                className={cn(
                  'rounded-lg border p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-accent',
                  isActive ? 'border-warning bg-highlight' : 'border-border bg-surface-raised',
                )}
              >
                <h3 className="font-semibold capitalize">{passage.section}</h3>
                <p className="mt-1 whitespace-pre-wrap">{passage.text}</p>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

import * as React from 'react';
import { ChevronRight } from 'lucide-react';

export interface FaqItem {
  question: string;
  answer: string;
}

export function Faq({ items }: { items: readonly FaqItem[] }) {
  return (
    <div className="flex flex-col gap-3">
      {items.map((item) => (
        <details key={item.question} className="group rounded-lg border border-border bg-card">
          <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-lg px-5 py-3 text-md font-medium [&::-webkit-details-marker]:hidden">
            <ChevronRight
              className="size-4 shrink-0 text-ink-muted transition-transform group-open:rotate-90"
              aria-hidden
            />
            {item.question}
          </summary>
          <p className="px-5 pb-5 pl-12 text-base text-ink-muted">{item.answer}</p>
        </details>
      ))}
    </div>
  );
}

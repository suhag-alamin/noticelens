'use client';

import Link from 'next/link';
import { useSimilarTenders } from './use-tender-detail';

export function SimilarRail({ tenderId }: { tenderId: string }) {
  const { data, isPending, isError } = useSimilarTenders(tenderId);
  return (
    <section
      aria-labelledby="similar-heading"
      className="rounded-lg border border-border bg-card p-4"
    >
      <h2 id="similar-heading" className="mb-2 text-base font-semibold">
        Similar tenders
      </h2>
      {isPending ? (
        <p className="text-sm text-ink-muted">Loading similar tenders</p>
      ) : isError ? (
        <p className="text-sm text-ink-muted">Similar tenders could not be loaded.</p>
      ) : data.length === 0 ? (
        <p className="text-sm text-ink-muted">No similar open tenders.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {data.map(({ tender }) => (
            <li key={tender.id}>
              <Link
                href={`/app/tenders/${tender.id}`}
                className="text-sm text-accent hover:underline"
              >
                {tender.title}, {tender.buyer.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

import { PIPELINE_STATES, type PipelineCountsDto } from '@noticelens/shared';
import { StatTile } from '@/components/tl/stat-tile';
import { PIPELINE_STATE_LABEL } from '@/lib/ingestion-view';

export function PipelineCounts({ counts }: { counts: PipelineCountsDto }) {
  return (
    <section
      aria-labelledby="pipeline-heading"
      className="rounded-lg border border-border bg-surface-raised p-5"
    >
      <h2 id="pipeline-heading" className="text-lg font-semibold">
        Enrichment pipeline
      </h2>
      <p className="mt-1 text-sm text-ink-muted">
        Current notice versions by stage. {counts.withSummary} have an AI summary; the rest are
        pending until opened, saved or matched.
      </p>
      <dl className="mt-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {PIPELINE_STATES.map((state) => (
          <StatTile key={state} label={PIPELINE_STATE_LABEL[state]} value={String(counts[state])} />
        ))}
      </dl>
    </section>
  );
}

import type { IngestHealthDto } from '@noticelens/shared';
import { Badge } from '@/components/ui/badge';
import { StatTile } from '@/components/tl/stat-tile';
import { formatDateTime } from '@/lib/format';
import { RUN_STATUS_BADGE } from '@/lib/ingestion-view';

export function HealthCard({ health }: { health: IngestHealthDto }) {
  const lastRun = health.lastRun ? RUN_STATUS_BADGE[health.lastRun.status] : null;
  return (
    <section
      aria-labelledby="health-heading"
      className="rounded-lg border border-border bg-surface-raised p-5"
    >
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="health-heading" className="text-lg font-semibold">
          TED source health
        </h2>
        <Badge variant={health.enabled ? 'success' : 'neutral'}>
          {health.enabled ? 'Enabled' : 'Disabled'}
        </Badge>
        {lastRun ? (
          <Badge variant={lastRun.variant}>Last run {lastRun.label.toLowerCase()}</Badge>
        ) : null}
      </div>
      <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Last successful run"
          value={health.lastSuccessAt ? formatDateTime(health.lastSuccessAt) : 'Never'}
          hint="The watermark for the next window"
        />
        <StatTile
          label="Next scheduled run"
          value={formatDateTime(health.nextRunAt)}
          hint="Hourly at minute 7"
        />
        <StatTile
          label="Open failures"
          value={String(health.openFailures)}
          hint={`${health.deadLettered} dead lettered`}
        />
        <StatTile
          label="Scope"
          value={
            health.scope.cpvPrefixes.length > 0
              ? `CPV ${health.scope.cpvPrefixes.join(', ')}`
              : 'All CPV'
          }
          hint={
            health.scope.countries.length > 0 ? health.scope.countries.join(', ') : 'All countries'
          }
        />
      </dl>
    </section>
  );
}

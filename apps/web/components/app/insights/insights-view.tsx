'use client';

import * as React from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { BlockSkeleton, PageHeader } from '@/components/app/page-header';
import { ChartCard, CHART_COLORS } from '@/components/app/charts/chart-card';
import { SeriesBarChart, SeriesLineChart } from '@/components/app/charts/charts';
import { useAppStore } from '@/components/app/app-store';
import { getProfile } from '@/lib/mock/profiles';
import { INSIGHTS } from '@/lib/mock/insights';

const RANGES = { '8': 'Last 8 weeks', '4': 'Last 4 weeks' } as const;
type RangeKey = keyof typeof RANGES;

export function InsightsSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <BlockSkeleton className="h-10 w-48" />
      <div className="grid gap-4 lg:grid-cols-2">
        {Array.from({ length: 4 }, (_, index) => (
          <BlockSkeleton key={index} className="h-80" />
        ))}
      </div>
    </div>
  );
}

export function InsightsView() {
  const { state } = useAppStore();
  const profile = getProfile(state.profileId);
  const [range, setRange] = React.useState<RangeKey>('8');
  const weeks = Number(range);
  const perWeek = INSIGHTS.perWeek.slice(-weeks);
  const deadlines = INSIGHTS.daysToDeadline.slice(-weeks);

  return (
    <div>
      <PageHeader
        title="Insights"
        description={`Notices in your countries and CPV codes (${profile.name}).`}
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <span id="range-label" className="text-sm text-ink-muted">
          Period
        </span>
        <Select value={range} onValueChange={(value) => setRange(value as RangeKey)}>
          <SelectTrigger aria-labelledby="range-label" className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(RANGES) as RangeKey[]).map((key) => (
              <SelectItem key={key} value={key}>
                {RANGES[key]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-sm text-ink-muted">Refreshed hourly from ingested TED notices.</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard
          title="Notices per week"
          description="All notices in scope, and the ones above your score threshold."
          summary={`Notices per week rose from ${perWeek[0]?.notices ?? 0} to ${perWeek.at(-1)?.notices ?? 0}.`}
          table={{
            columns: ['Week', 'Notices', 'Relevant'],
            rows: perWeek.map((point) => [point.week, point.notices, point.relevant]),
          }}
        >
          <SeriesLineChart
            data={perWeek}
            xKey="week"
            series={[
              { key: 'notices', label: 'All notices', color: CHART_COLORS.muted },
              { key: 'relevant', label: 'Relevant to you', color: CHART_COLORS.primary },
            ]}
          />
        </ChartCard>
        <ChartCard
          title="Top buyers"
          description="Buyers with the most relevant notices."
          summary={`${INSIGHTS.topBuyers[0]?.name ?? 'Top buyer'} published the most relevant notices.`}
          table={{
            columns: ['Buyer', 'Notices'],
            rows: INSIGHTS.topBuyers.map((entry) => [entry.name, entry.count]),
          }}
        >
          <SeriesBarChart
            data={INSIGHTS.topBuyers}
            xKey="name"
            isHorizontal
            labelWidth={150}
            series={[{ key: 'count', label: 'Notices', color: CHART_COLORS.primary }]}
          />
        </ChartCard>
        <ChartCard
          title="Top countries"
          description="Where the notices come from."
          summary={`${INSIGHTS.topCountries[0]?.name ?? 'Top country'} has the most notices.`}
          table={{
            columns: ['Country', 'Notices'],
            rows: INSIGHTS.topCountries.map((entry) => [entry.name, entry.count]),
          }}
        >
          <SeriesBarChart
            data={INSIGHTS.topCountries}
            xKey="name"
            series={[{ key: 'count', label: 'Notices', color: CHART_COLORS.primary }]}
          />
        </ChartCard>
        <ChartCard
          title="Value distribution"
          description="Estimated contract value in EUR."
          summary="Most notices are valued between EUR 100k and 250k."
          table={{
            columns: ['Value band', 'Notices'],
            rows: INSIGHTS.valueDistribution.map((entry) => [entry.name, entry.count]),
          }}
        >
          <SeriesBarChart
            data={INSIGHTS.valueDistribution}
            xKey="name"
            series={[{ key: 'count', label: 'Notices', color: CHART_COLORS.secondary }]}
          />
        </ChartCard>
        <ChartCard
          title="Procedure types"
          description="How buyers run their procurements."
          summary="Open procedures are by far the most common."
          table={{
            columns: ['Procedure', 'Notices'],
            rows: INSIGHTS.procedureTypes.map((entry) => [entry.name, entry.count]),
          }}
        >
          <SeriesBarChart
            data={INSIGHTS.procedureTypes}
            xKey="name"
            isHorizontal
            labelWidth={90}
            series={[{ key: 'count', label: 'Notices', color: CHART_COLORS.primary }]}
          />
        </ChartCard>
        <ChartCard
          title="Average days to deadline"
          description="How long you have to respond on average."
          summary={`Average time to deadline is about ${deadlines.at(-1)?.days ?? 0} days.`}
          table={{
            columns: ['Week', 'Days'],
            rows: deadlines.map((point) => [point.week, point.days]),
          }}
        >
          <SeriesLineChart
            data={deadlines}
            xKey="week"
            series={[{ key: 'days', label: 'Days', color: CHART_COLORS.secondary }]}
          />
        </ChartCard>
      </div>
    </div>
  );
}

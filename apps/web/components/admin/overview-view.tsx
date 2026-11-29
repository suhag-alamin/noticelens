'use client';

import * as React from 'react';
import { StatTile } from '@/components/tl';
import { ChartCard, CHART_COLORS } from '@/components/app/charts/chart-card';
import { SeriesBarChart } from '@/components/app/charts/charts';
import { formatNumber } from '@/lib/format';
import { ADMIN_OVERVIEW } from '@/lib/mock/admin';

export function OverviewView() {
  const data = ADMIN_OVERVIEW;
  return (
    <div className="flex flex-col gap-6">
      <dl className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
        <StatTile label="Users" value={formatNumber(data.users)} />
        <StatTile label="Workspaces" value={formatNumber(data.workspaces)} />
        <StatTile
          label="Subscriptions"
          value={formatNumber(data.activeSubscriptions)}
          hint="Stripe test mode"
        />
        <StatTile label="Tenders ingested" value={formatNumber(data.tendersIngested)} />
        <StatTile label="Queue depth" value={formatNumber(data.queueDepth)} hint="Jobs waiting" />
        <StatTile label="Error rate" value={`${data.errorRatePct}%`} hint="Last 24 hours" />
      </dl>
      <ChartCard
        title="Ingested and failed per day"
        description="Notices processed by the hourly runs."
        summary="About 1,200 notices are ingested per day with fewer than 10 failures."
        table={{
          columns: ['Day', 'Ingested', 'Failed'],
          rows: data.daily.map((entry) => [entry.day, entry.ingested, entry.failed]),
        }}
      >
        <SeriesBarChart
          data={data.daily}
          xKey="day"
          isStacked
          series={[
            { key: 'ingested', label: 'Ingested', color: CHART_COLORS.primary },
            { key: 'failed', label: 'Failed', color: 'var(--danger)' },
          ]}
        />
      </ChartCard>
    </div>
  );
}

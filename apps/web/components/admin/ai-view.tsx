'use client';

import * as React from 'react';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { StatTile } from '@/components/tl';
import { ChartCard, CHART_COLORS } from '@/components/app/charts/chart-card';
import { SeriesBarChart } from '@/components/app/charts/charts';
import { formatNumber } from '@/lib/format';
import { AI_USAGE_DAILY, AI_USAGE_ROWS } from '@/lib/mock/admin';

export function AiView() {
  const calls = AI_USAGE_ROWS.reduce((sum, row) => sum + row.calls, 0);
  const tokens = AI_USAGE_ROWS.reduce((sum, row) => sum + row.tokens, 0);
  const failovers = AI_USAGE_ROWS.reduce((sum, row) => sum + row.failovers, 0);
  return (
    <div className="flex flex-col gap-6">
      <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile label="Calls (7 days)" value={formatNumber(calls)} />
        <StatTile label="Tokens" value={`${(tokens / 1_000_000).toFixed(1)}M`} />
        <StatTile label="Failovers" value={formatNumber(failovers)} hint="Gemini to Groq" />
        <StatTile label="Estimated cost" value="EUR 0" hint="Free tiers" />
      </dl>
      <ChartCard
        title="Calls per day by provider"
        description="Gemini is primary, Groq is the fallback."
        summary="Gemini handles roughly two thirds of all calls each day."
        table={{
          columns: ['Day', 'Gemini', 'Groq'],
          rows: AI_USAGE_DAILY.map((entry) => [entry.day, entry.gemini, entry.groq]),
        }}
      >
        <SeriesBarChart
          data={AI_USAGE_DAILY}
          xKey="day"
          isStacked
          series={[
            { key: 'gemini', label: 'Gemini', color: CHART_COLORS.primary },
            { key: 'groq', label: 'Groq', color: CHART_COLORS.secondary },
          ]}
        />
      </ChartCard>
      <section aria-labelledby="tasks-heading" className="flex flex-col gap-3">
        <h2 id="tasks-heading" className="text-lg font-semibold">
          By task
        </h2>
        <Table aria-labelledby="tasks-heading">
          <TableHeader>
            <TableRow>
              <TableHead>Task</TableHead>
              <TableHead>Provider</TableHead>
              <TableHead className="text-right">Calls</TableHead>
              <TableHead className="text-right">Tokens</TableHead>
              <TableHead className="text-right">p50 ms</TableHead>
              <TableHead className="text-right">p95 ms</TableHead>
              <TableHead className="text-right">Cache hit</TableHead>
              <TableHead className="text-right">Failovers</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {AI_USAGE_ROWS.map((row) => (
              <TableRow key={`${row.task}-${row.provider}`}>
                <TableCell className="text-ink capitalize">{row.task}</TableCell>
                <TableCell>
                  <Badge variant="neutral" className="capitalize">
                    {row.provider}
                  </Badge>
                </TableCell>
                <TableCell className="text-right font-mono">{formatNumber(row.calls)}</TableCell>
                <TableCell className="text-right font-mono">{formatNumber(row.tokens)}</TableCell>
                <TableCell className="text-right font-mono">{row.p50Ms}</TableCell>
                <TableCell className="text-right font-mono">{row.p95Ms}</TableCell>
                <TableCell className="text-right font-mono">{row.cacheHitPct}%</TableCell>
                <TableCell className="text-right font-mono">{row.failovers}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
    </div>
  );
}

'use client';

import * as React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CHART_COLORS, TOOLTIP_STYLE } from './chart-card';

const AXIS_TICK = { fill: CHART_COLORS.text, fontSize: 12 } as const;
const MARGIN = { top: 8, right: 8, bottom: 0, left: 0 } as const;

interface LineSeries {
  key: string;
  label: string;
  color: string;
}

export function SeriesLineChart({
  data,
  xKey,
  series,
}: {
  data: readonly object[];
  xKey: string;
  series: readonly LineSeries[];
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={[...data]} margin={MARGIN} accessibilityLayer={false}>
        <CartesianGrid stroke={CHART_COLORS.grid} vertical={false} />
        <XAxis
          dataKey={xKey}
          tick={AXIS_TICK}
          tickLine={false}
          axisLine={{ stroke: CHART_COLORS.grid }}
        />
        <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={36} />
        <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ stroke: CHART_COLORS.grid }} />
        {series.length > 1 ? (
          <Legend wrapperStyle={{ fontSize: 12, color: CHART_COLORS.text }} />
        ) : null}
        {series.map((entry) => (
          <Line
            key={entry.key}
            type="monotone"
            dataKey={entry.key}
            name={entry.label}
            stroke={entry.color}
            strokeWidth={2.5}
            dot={{ r: 3, fill: entry.color }}
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

export function SeriesBarChart({
  data,
  xKey,
  series,
  isHorizontal = false,
  isStacked = false,
  labelWidth = 120,
}: {
  data: readonly object[];
  xKey: string;
  series: readonly LineSeries[];
  isHorizontal?: boolean;
  isStacked?: boolean;
  labelWidth?: number;
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={[...data]}
        layout={isHorizontal ? 'vertical' : 'horizontal'}
        margin={MARGIN}
        accessibilityLayer={false}
      >
        <CartesianGrid
          stroke={CHART_COLORS.grid}
          horizontal={!isHorizontal}
          vertical={isHorizontal}
        />
        {isHorizontal ? (
          <>
            <XAxis type="number" tick={AXIS_TICK} tickLine={false} axisLine={false} />
            <YAxis
              type="category"
              dataKey={xKey}
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              width={labelWidth}
            />
          </>
        ) : (
          <>
            <XAxis
              dataKey={xKey}
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={{ stroke: CHART_COLORS.grid }}
            />
            <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={40} />
          </>
        )}
        <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'var(--surface-sunken)' }} />
        {series.length > 1 ? (
          <Legend wrapperStyle={{ fontSize: 12, color: CHART_COLORS.text }} />
        ) : null}
        {series.map((entry) => (
          <Bar
            key={entry.key}
            dataKey={entry.key}
            name={entry.label}
            fill={entry.color}
            radius={isStacked ? 0 : [4, 4, 0, 0]}
            {...(isStacked ? { stackId: 'stack' } : {})}
            isAnimationActive={false}
          />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

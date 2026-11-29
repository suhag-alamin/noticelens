import * as React from 'react';
import { cn } from '@/lib/utils';

export const CHART_COLORS = {
  primary: 'var(--accent)',
  secondary: 'var(--score-mid)',
  muted: 'var(--border-strong)',
  grid: 'var(--border)',
  text: 'var(--ink-muted)',
} as const;

export const TOOLTIP_STYLE = {
  background: 'var(--surface-raised)',
  border: '1px solid var(--border)',
  borderRadius: 8,
  color: 'var(--ink)',
  fontSize: 13,
} as const;

interface ChartCardProps {
  title: string;
  description: string;
  summary: string;
  table: { columns: readonly string[]; rows: readonly (readonly (string | number)[])[] };
  className?: string;
  children: React.ReactNode;
}

export function ChartCard({
  title,
  description,
  summary,
  table,
  className,
  children,
}: ChartCardProps) {
  const id = React.useId();
  return (
    <figure
      aria-labelledby={`${id}-title`}
      className={cn('rounded-lg border border-border bg-card p-4', className)}
    >
      <figcaption>
        <h2 id={`${id}-title`} className="text-base font-semibold">
          {title}
        </h2>
        <p className="text-sm text-ink-muted">{description}</p>
      </figcaption>
      <div role="img" aria-label={summary} className="mt-3 h-64">
        {children}
      </div>
      <table className="sr-only">
        <caption>{title}</caption>
        <thead>
          <tr>
            {table.columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, cellIndex) => (
                <td key={cellIndex}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

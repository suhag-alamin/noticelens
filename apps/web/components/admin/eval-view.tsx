'use client';

import * as React from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, fieldAria } from '@/components/ui/field';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { formatDate } from '@/lib/format';
import { EVAL_QUEUE, EVAL_RUNS } from '@/lib/mock/admin';
import type { EvalLabel, EvalMetricsDto } from '@noticelens/shared';
import { cn } from '@/lib/utils';

const TOTAL_TO_LABEL = 600;
const ALREADY_LABELED = 412;

const LABEL_BUTTONS: readonly { key: string; label: string; value: EvalLabel }[] = [
  { key: '1', label: 'Relevant', value: 'relevant' },
  { key: '2', label: 'Not relevant', value: 'not-relevant' },
  { key: '3', label: 'Unsure', value: 'unsure' },
];

function LabelingTool() {
  const { toast } = useToast();
  const [index, setIndex] = React.useState(0);
  const [labeled, setLabeled] = React.useState(ALREADY_LABELED);
  const [reason, setReason] = React.useState('');
  const item = EVAL_QUEUE[index % EVAL_QUEUE.length];

  const apply = React.useCallback(
    (label: EvalLabel) => {
      setLabeled((current) => current + 1);
      toast({ title: `Saved as ${label.replace('-', ' ')}` });
      setReason('');
      setIndex((current) => current + 1);
    },
    [toast],
  );

  const skip = React.useCallback(() => {
    toast({ title: 'Skipped' });
    setIndex((current) => current + 1);
  }, [toast]);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const button = LABEL_BUTTONS.find((entry) => entry.key === event.key);
      if (button) apply(button.value);
      if (event.key.toLowerCase() === 'n') skip();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [apply, skip]);

  if (!item) return null;
  const percent = Math.round((labeled / TOTAL_TO_LABEL) * 100);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <p className="flex justify-between text-sm">
          <span>Progress</span>
          <span className="font-mono">
            {labeled} / {TOTAL_TO_LABEL}
          </span>
        </p>
        <Progress value={percent} aria-label="Labeling progress" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section
          aria-labelledby="notice-heading"
          className="rounded-lg border border-border bg-card p-5"
        >
          <h2 id="notice-heading" className="text-lg font-semibold">
            Notice
          </h2>
          <p className="mt-2 text-base font-semibold">{item.tenderTitle}</p>
          <p className="text-sm text-ink-muted">{item.tenderBuyer}</p>
          <p className="mt-3 text-base">{item.tenderText}</p>
        </section>
        <section
          aria-labelledby="profile-heading"
          className="rounded-lg border border-border bg-card p-5"
        >
          <h2 id="profile-heading" className="text-lg font-semibold">
            Company profile
          </h2>
          <p className="mt-2 text-base font-semibold">{item.profileName}</p>
          <p className="mt-3 text-base">{item.profileSummary}</p>
        </section>
      </div>
      <div role="group" aria-label="Label this pair" className="grid gap-3 sm:grid-cols-3">
        {LABEL_BUTTONS.map((button) => (
          <Button
            key={button.value}
            size="lg"
            variant={button.value === 'relevant' ? 'primary' : 'secondary'}
            onClick={() => apply(button.value)}
            aria-keyshortcuts={button.key}
            className="h-16 text-lg"
          >
            {button.label}
            <kbd className="ml-2 rounded-sm border border-border-strong px-1.5 font-mono text-sm">
              {button.key}
            </kbd>
          </Button>
        ))}
      </div>
      <Field
        id="label-reason"
        label="Reason (optional)"
        hint="Press 1, 2 or 3 to label, n to skip. Shortcuts pause while you type here."
      >
        <Textarea
          {...fieldAria('label-reason', undefined, 'hint')}
          rows={2}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      <div>
        <Button variant="ghost" onClick={skip} aria-keyshortcuts="n">
          Skip this pair{' '}
          <kbd className="ml-2 rounded-sm border border-border-strong px-1.5 font-mono text-sm">
            n
          </kbd>
        </Button>
      </div>
    </div>
  );
}

const METRIC_LABELS: readonly {
  key: keyof EvalMetricsDto;
  label: string;
  isLowerBetter?: boolean;
}[] = [
  { key: 'precision', label: 'Precision' },
  { key: 'recall', label: 'Recall' },
  { key: 'f1', label: 'F1' },
  { key: 'precisionAt10', label: 'Precision@10' },
  { key: 'faithfulness', label: 'Faithfulness' },
  { key: 'requirementAccuracy', label: 'Requirement accuracy' },
  { key: 'p95Ms', label: 'Latency p95 (ms)', isLowerBetter: true },
];

function RunsTable() {
  return (
    <Table aria-label="Eval runs">
      <TableHeader>
        <TableRow>
          <TableHead>Run</TableHead>
          <TableHead>Date</TableHead>
          <TableHead>Mode</TableHead>
          <TableHead>Model</TableHead>
          <TableHead>Prompt</TableHead>
          <TableHead className="text-right">F1</TableHead>
          <TableHead className="text-right">Precision</TableHead>
          <TableHead className="text-right">Faithfulness</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {EVAL_RUNS.map((run) => (
          <TableRow key={run.id}>
            <TableCell className="text-ink">
              <span className="font-mono">{run.commit}</span>{' '}
              {run.isBaseline ? <Badge variant="success">Baseline</Badge> : null}
            </TableCell>
            <TableCell>{formatDate(run.at)}</TableCell>
            <TableCell className="capitalize">{run.mode}</TableCell>
            <TableCell>{run.model}</TableCell>
            <TableCell className="font-mono">{run.promptVersion}</TableCell>
            <TableCell className="text-right font-mono text-ink">
              {run.metrics.f1.toFixed(2)}
            </TableCell>
            <TableCell className="text-right font-mono">
              {run.metrics.precision.toFixed(2)}
            </TableCell>
            <TableCell className="text-right font-mono">
              {run.metrics.faithfulness.toFixed(2)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function CompareView() {
  const [a, setA] = React.useState(EVAL_RUNS[1]?.id ?? '');
  const [b, setB] = React.useState(EVAL_RUNS[0]?.id ?? '');
  const runA = EVAL_RUNS.find((run) => run.id === a);
  const runB = EVAL_RUNS.find((run) => run.id === b);
  const picker = (id: string, label: string, value: string, onChange: (next: string) => void) => (
    <div className="flex flex-col gap-1.5">
      <span id={id} className="text-sm font-medium">
        {label}
      </span>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-labelledby={id} className="w-64">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {EVAL_RUNS.map((run) => (
            <SelectItem key={run.id} value={run.id}>
              {run.commit}, {run.promptVersion}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-4">
        {picker('cmp-a', 'Run A', a, setA)}
        {picker('cmp-b', 'Run B', b, setB)}
      </div>
      {runA && runB ? (
        <Table aria-label="Run comparison">
          <TableHeader>
            <TableRow>
              <TableHead>Metric</TableHead>
              <TableHead className="text-right">A ({runA.commit})</TableHead>
              <TableHead className="text-right">B ({runB.commit})</TableHead>
              <TableHead className="text-right">Change</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {METRIC_LABELS.map((metric) => {
              const valueA = runA.metrics[metric.key];
              const valueB = runB.metrics[metric.key];
              const delta = valueB - valueA;
              const isBetter = metric.isLowerBetter ? delta < 0 : delta > 0;
              const text = metric.key === 'p95Ms' ? delta.toFixed(0) : delta.toFixed(2);
              return (
                <TableRow key={metric.key}>
                  <TableCell className="text-ink">{metric.label}</TableCell>
                  <TableCell className="text-right font-mono">
                    {metric.key === 'p95Ms' ? valueA : valueA.toFixed(2)}
                  </TableCell>
                  <TableCell className="text-right font-mono">
                    {metric.key === 'p95Ms' ? valueB : valueB.toFixed(2)}
                  </TableCell>
                  <TableCell
                    className={cn(
                      'text-right font-mono font-semibold',
                      delta === 0 ? 'text-ink-muted' : isBetter ? 'text-success' : 'text-danger',
                    )}
                  >
                    {delta > 0 ? '+' : ''}
                    {text}
                    <span className="sr-only">
                      {delta === 0 ? ', no change' : isBetter ? ', better' : ', worse'}
                    </span>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      ) : null}
      <p className="text-sm text-ink-muted">
        CI fails when F1 drops more than 0.03 below the accepted baseline.
      </p>
    </div>
  );
}

export function EvalView() {
  return (
    <Tabs defaultValue="label">
      <TabsList>
        <TabsTrigger value="label">Label</TabsTrigger>
        <TabsTrigger value="runs">Runs</TabsTrigger>
        <TabsTrigger value="compare">Compare</TabsTrigger>
      </TabsList>
      <TabsContent value="label">
        <LabelingTool />
      </TabsContent>
      <TabsContent value="runs">
        <RunsTable />
      </TabsContent>
      <TabsContent value="compare">
        <CompareView />
      </TabsContent>
    </Tabs>
  );
}

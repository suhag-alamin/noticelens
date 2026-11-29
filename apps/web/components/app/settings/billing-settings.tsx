'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { formatDate } from '@/lib/format';
import { BILLING } from '@/lib/mock/workspace';
import { SettingsCard } from './settings-screen';

export function BillingSettings() {
  const { toast } = useToast();
  return (
    <div className="flex flex-col gap-4">
      <p role="note" className="rounded-lg border border-border bg-highlight px-4 py-3 text-sm">
        Demo billing: Stripe test mode. No real charges are made. Use the card 4242 4242 4242 4242
        to try checkout.
      </p>
      <SettingsCard title="Plan">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 text-base font-semibold capitalize">
              {BILLING.plan} plan <Badge variant="success">Active</Badge>
            </p>
            <p className="text-sm text-ink-muted">
              EUR 29 per month. Renews on {formatDate(BILLING.renewsAt)}.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() =>
                toast({
                  title: 'Opening the Stripe portal',
                  description: 'Mock only. No redirect in this build.',
                })
              }
            >
              Manage in Stripe portal
            </Button>
            <Button
              onClick={() =>
                toast({
                  title: 'Checkout started',
                  description: 'Mock only. No redirect in this build.',
                })
              }
            >
              Upgrade to Team
            </Button>
          </div>
        </div>
      </SettingsCard>
      <SettingsCard title="Usage" description="Limits reset at the end of each period.">
        <ul className="flex flex-col gap-4">
          {BILLING.usage.map((entry) => (
            <li key={entry.label} className="flex flex-col gap-1.5">
              <p className="flex justify-between text-sm">
                <span>
                  {entry.label} <span className="text-ink-muted">({entry.period})</span>
                </span>
                <span className="font-mono">
                  {entry.used} / {entry.limit ?? 'unlimited'}
                </span>
              </p>
              {entry.limit ? (
                <Progress
                  value={Math.round((entry.used / entry.limit) * 100)}
                  aria-label={`${entry.label} used`}
                />
              ) : null}
            </li>
          ))}
        </ul>
      </SettingsCard>
      <SettingsCard title="Invoices">
        <Table aria-label="Invoices">
          <TableHeader>
            <TableRow>
              <TableHead>Invoice</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Amount</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {BILLING.invoices.map((invoice) => (
              <TableRow key={invoice.id}>
                <TableCell className="font-mono text-ink">{invoice.id}</TableCell>
                <TableCell>{formatDate(invoice.date)}</TableCell>
                <TableCell className="font-mono">EUR {invoice.amountEur}</TableCell>
                <TableCell>
                  <Badge
                    variant={invoice.status === 'paid' ? 'success' : 'warning'}
                    className="capitalize"
                  >
                    {invoice.status}
                  </Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </SettingsCard>
    </div>
  );
}

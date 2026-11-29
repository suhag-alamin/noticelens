'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, fieldAria } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { SettingsCard } from './settings-screen';

const WORKSPACE_NAME = 'Nordlicht Digital';

export function DataSettings() {
  const { toast } = useToast();
  const [isOpen, setIsOpen] = React.useState(false);
  const [confirm, setConfirm] = React.useState('');
  const [isExporting, setIsExporting] = React.useState(false);

  const requestExport = () => {
    setIsExporting(true);
    window.setTimeout(() => {
      setIsExporting(false);
      toast({
        title: 'Export queued',
        description: 'We email you a download link within a few minutes.',
        tone: 'success',
      });
    }, 800);
  };

  const canDelete = confirm === WORKSPACE_NAME;

  return (
    <div className="flex flex-col gap-4">
      <SettingsCard
        title="Export your data"
        description="Profiles, pipeline, notes and comments as JSON and CSV."
      >
        <Button variant="secondary" onClick={requestExport} disabled={isExporting}>
          {isExporting ? 'Requesting' : 'Request export'}
        </Button>
      </SettingsCard>
      <SettingsCard
        title="Delete workspace"
        description="Removes all profiles, pipeline items and notes after 30 days. Only the owner can do this."
      >
        <Button variant="danger" onClick={() => setIsOpen(true)}>
          Delete workspace
        </Button>
      </SettingsCard>
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {WORKSPACE_NAME}?</DialogTitle>
            <DialogDescription>
              This cannot be undone after 30 days. Type the workspace name to confirm.
            </DialogDescription>
          </DialogHeader>
          <Field id="delete-confirm" label={`Type "${WORKSPACE_NAME}"`}>
            <Input
              {...fieldAria('delete-confirm', undefined)}
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
            />
          </Field>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setIsOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={!canDelete}
              onClick={() => {
                setIsOpen(false);
                setConfirm('');
                toast({
                  title: 'Deletion scheduled',
                  description: 'Mock only. Nothing was deleted.',
                  tone: 'danger',
                });
              }}
            >
              Delete workspace
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

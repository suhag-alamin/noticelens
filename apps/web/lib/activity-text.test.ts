import type { PipelineActivityDto } from '@noticelens/shared';
import { describe, expect, it } from 'vitest';
import { describeActivity } from './activity-text';

const actor = { id: 'u1', name: 'Ana', email: 'ana@x.io', initials: 'A' };
const base: PipelineActivityDto = {
  id: '1',
  kind: 'created',
  actor,
  at: '2026-12-18T10:00:00Z',
  from: null,
  to: null,
  assignee: null,
  body: null,
  mentions: [],
};

describe('describeActivity', () => {
  it('describes each kind in plain words', () => {
    expect(describeActivity(base)).toBe('saved this tender to the pipeline');
    expect(describeActivity({ ...base, kind: 'stage_changed', from: 'watching', to: 'no_bid' })).toBe(
      'moved it from Watching to No-bid',
    );
    expect(describeActivity({ ...base, kind: 'moved', to: 'won' })).toBe('reordered it in Won');
    expect(describeActivity({ ...base, kind: 'assigned', assignee: actor })).toBe('assigned it to Ana');
    expect(describeActivity({ ...base, kind: 'assigned' })).toBe('removed the assignee');
  });
});

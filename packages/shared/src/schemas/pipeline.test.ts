import { describe, expect, it } from 'vitest';
import { commentCreateSchema, notificationsReadSchema, pipelineMoveSchema } from './pipeline';

describe('pipeline schemas', () => {
  it('requires a version and at least one change', () => {
    expect(pipelineMoveSchema.safeParse({ version: 1 }).success).toBe(false);
    expect(pipelineMoveSchema.safeParse({ stage: 'preparing' }).success).toBe(false);
    expect(pipelineMoveSchema.safeParse({ version: 1, stage: 'preparing' }).success).toBe(true);
  });

  it('accepts clearing the assignee', () => {
    expect(pipelineMoveSchema.safeParse({ version: 2, assigneeId: null }).success).toBe(true);
  });

  it('rejects unknown stages and keys', () => {
    expect(pipelineMoveSchema.safeParse({ version: 1, stage: 'done' }).success).toBe(false);
    expect(pipelineMoveSchema.safeParse({ version: 1, stage: 'won', extra: 1 }).success).toBe(false);
  });

  it('trims comments and rejects empty or oversized bodies', () => {
    expect(commentCreateSchema.parse({ body: '  hi  ' }).body).toBe('hi');
    expect(commentCreateSchema.safeParse({ body: '   ' }).success).toBe(false);
    expect(commentCreateSchema.safeParse({ body: 'x'.repeat(5001) }).success).toBe(false);
  });

  it('allows marking all notifications read with no ids', () => {
    expect(notificationsReadSchema.safeParse({}).success).toBe(true);
    expect(notificationsReadSchema.safeParse({ ids: ['nope'] }).success).toBe(false);
  });
});

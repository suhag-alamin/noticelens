import { describe, expect, it } from 'vitest';
import { AUDIT_ACTIONS } from './audit';

describe('audit actions', () => {
  it('uses unique dotted names', () => {
    const values = Object.values(AUDIT_ACTIONS);

    expect(new Set(values).size).toBe(values.length);
    for (const value of values) {
      expect(value).toMatch(/^[a-z0-9_]+(\.[a-z0-9_]+)+$/);
    }
  });
});

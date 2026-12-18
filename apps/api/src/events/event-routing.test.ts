import { describe, expect, it } from 'vitest';
import { routeEvent } from './event-routing';

describe('routeEvent', () => {
  it('names known event types', () => {
    expect(routeEvent('{"type":"tender"}', 'u1')).toBe('tender');
    expect(routeEvent('{"type":"pipeline"}', 'u1')).toBe('pipeline');
    expect(routeEvent('{"type":"job"}', 'u1')).toBe('job');
  });

  it('falls back to job for unknown types and bad JSON', () => {
    expect(routeEvent('{"type":"other"}', 'u1')).toBe('job');
    expect(routeEvent('nope', 'u1')).toBe('job');
    expect(routeEvent('null', 'u1')).toBe('job');
  });

  it('delivers a notification only to its owner', () => {
    const payload = '{"type":"notification","userId":"u1"}';
    expect(routeEvent(payload, 'u1')).toBe('notification');
    expect(routeEvent(payload, 'u2')).toBeNull();
  });
});

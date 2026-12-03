import { describe, expect, test } from 'vitest';
import { CircuitBreaker, DEFAULT_BREAKER_POLICY } from './breaker';

function setup() {
  const clock = { now: 0 };
  const breaker = new CircuitBreaker(DEFAULT_BREAKER_POLICY, () => clock.now);
  return { clock, breaker };
}

function failTimes(breaker: CircuitBreaker, count: number): void {
  for (let i = 0; i < count; i += 1) {
    breaker.onFailure();
  }
}

describe('CircuitBreaker', () => {
  test('starts closed and allows requests', () => {
    const { breaker } = setup();
    expect(breaker.state()).toBe('closed');
    expect(breaker.canRequest()).toBe(true);
  });

  test('opens after 5 failures within 60 seconds', () => {
    const { breaker } = setup();
    failTimes(breaker, 4);
    expect(breaker.state()).toBe('closed');
    breaker.onFailure();
    expect(breaker.state()).toBe('open');
    expect(breaker.canRequest()).toBe(false);
  });

  test('does not open when failures are spread beyond the window', () => {
    const { clock, breaker } = setup();
    failTimes(breaker, 4);
    clock.now = 61_000;
    breaker.onFailure();
    expect(breaker.state()).toBe('closed');
  });

  test('goes half open after 30 seconds and allows a single probe', () => {
    const { clock, breaker } = setup();
    failTimes(breaker, 5);
    clock.now = 29_999;
    expect(breaker.state()).toBe('open');
    clock.now = 30_000;
    expect(breaker.state()).toBe('half_open');
    expect(breaker.canRequest()).toBe(true);
    expect(breaker.canRequest()).toBe(false);
  });

  test('closes when the probe succeeds', () => {
    const { clock, breaker } = setup();
    failTimes(breaker, 5);
    clock.now = 30_000;
    breaker.canRequest();
    breaker.onSuccess();
    expect(breaker.state()).toBe('closed');
    expect(breaker.canRequest()).toBe(true);
  });

  test('reopens for another 30 seconds when the probe fails', () => {
    const { clock, breaker } = setup();
    failTimes(breaker, 5);
    clock.now = 30_000;
    breaker.canRequest();
    breaker.onFailure();
    expect(breaker.state()).toBe('open');
    expect(breaker.retryAfterMs()).toBe(30_000);
    clock.now = 59_999;
    expect(breaker.state()).toBe('open');
    clock.now = 60_000;
    expect(breaker.state()).toBe('half_open');
  });

  test('success clears accumulated failures', () => {
    const { breaker } = setup();
    failTimes(breaker, 4);
    breaker.onSuccess();
    failTimes(breaker, 4);
    expect(breaker.state()).toBe('closed');
  });

  test('releasing an unresolved probe lets the next caller probe again', () => {
    const { clock, breaker } = setup();
    failTimes(breaker, 5);
    clock.now = 30_000;
    const permit = breaker.acquire();
    expect(permit).not.toBeNull();
    expect(breaker.canRequest()).toBe(false);
    breaker.release(permit!);
    expect(breaker.canRequest()).toBe(true);
  });

  test('a permit taken while closed does not clear a later probe', () => {
    const { clock, breaker } = setup();
    const early = breaker.acquire();
    failTimes(breaker, 5);
    clock.now = 30_000;
    expect(breaker.canRequest()).toBe(true);
    breaker.release(early!);
    expect(breaker.canRequest()).toBe(false);
  });

  test('reclaims a probe that was never resolved after the half open interval', () => {
    const { clock, breaker } = setup();
    failTimes(breaker, 5);
    clock.now = 30_000;
    breaker.canRequest();
    clock.now = 59_999;
    expect(breaker.canRequest()).toBe(false);
    clock.now = 60_000;
    expect(breaker.canRequest()).toBe(true);
  });
});

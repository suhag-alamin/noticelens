export interface BreakerPermit {
  probeStartedAt: number | null;
}

export type BreakerState = 'closed' | 'open' | 'half_open';

export interface BreakerPolicy {
  failureThreshold: number;
  windowMs: number;
  halfOpenAfterMs: number;
}

export const DEFAULT_BREAKER_POLICY: BreakerPolicy = {
  failureThreshold: 5,
  windowMs: 60_000,
  halfOpenAfterMs: 30_000,
};

export class CircuitBreaker {
  private failures: readonly number[] = [];
  private openedAt: number | null = null;
  private probeStartedAt: number | null = null;

  constructor(
    private readonly policy: BreakerPolicy,
    private readonly now: () => number = Date.now,
  ) {}

  state(): BreakerState {
    if (this.openedAt === null) {
      return 'closed';
    }
    return this.now() - this.openedAt >= this.policy.halfOpenAfterMs ? 'half_open' : 'open';
  }

  acquire(): BreakerPermit | null {
    const current = this.state();
    if (current === 'closed') {
      return { probeStartedAt: null };
    }
    if (current === 'half_open' && this.isProbeFree()) {
      const probeStartedAt = this.now();
      this.probeStartedAt = probeStartedAt;
      return { probeStartedAt };
    }
    return null;
  }

  canRequest(): boolean {
    return this.acquire() !== null;
  }

  release(permit: BreakerPermit): void {
    if (permit.probeStartedAt !== null && this.probeStartedAt === permit.probeStartedAt) {
      this.probeStartedAt = null;
    }
  }

  private isProbeFree(): boolean {
    return this.probeStartedAt === null || this.now() - this.probeStartedAt >= this.policy.halfOpenAfterMs;
  }

  retryAfterMs(): number {
    if (this.openedAt === null) {
      return 0;
    }
    return Math.max(0, this.policy.halfOpenAfterMs - (this.now() - this.openedAt));
  }

  onSuccess(): void {
    this.failures = [];
    this.openedAt = null;
    this.probeStartedAt = null;
  }

  onFailure(): void {
    const now = this.now();
    if (this.openedAt !== null) {
      this.openedAt = now;
      this.probeStartedAt = null;
      return;
    }
    const recent = this.failures.filter((at) => now - at < this.policy.windowMs);
    this.failures = [...recent, now];
    if (this.failures.length >= this.policy.failureThreshold) {
      this.openedAt = now;
      this.failures = [];
    }
  }
}

import { Inject, Injectable } from '@nestjs/common';
import type { Logger } from 'pino';
import { HEALTH_CHECKS, HEALTH_TIMEOUT_MS, LOGGER } from '../tokens';

export interface HealthCheck {
  name: string;
  check(): Promise<void>;
}

export type CheckState = 'ok' | 'fail';

export interface Readiness {
  status: CheckState;
  checks: Record<string, CheckState>;
}

@Injectable()
export class HealthService {
  constructor(
    @Inject(HEALTH_CHECKS) private readonly checks: readonly HealthCheck[],
    @Inject(LOGGER) private readonly logger: Logger,
    @Inject(HEALTH_TIMEOUT_MS) private readonly timeoutMs: number,
  ) {}

  async readiness(): Promise<Readiness> {
    const results = await Promise.all(
      this.checks.map(async ({ name, check }) => [name, await this.run(name, check)] as const),
    );
    const checks = Object.fromEntries(results);
    const status = results.every(([, state]) => state === 'ok') ? 'ok' : 'fail';
    return { status, checks };
  }

  private async run(name: string, check: () => Promise<void>): Promise<CheckState> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`check timed out after ${this.timeoutMs}ms`)),
        this.timeoutMs,
      );
    });
    try {
      await Promise.race([check(), timeout]);
      return 'ok';
    } catch (error) {
      this.logger.warn({ err: error, check: name }, 'readiness check failed');
      return 'fail';
    } finally {
      clearTimeout(timer);
    }
  }
}

import { describe, expect, it, vi } from 'vitest';
import { HealthService } from './health.service';

function service(checks: Array<{ name: string; check: () => Promise<void> }>) {
  const logger = { warn: vi.fn() };
  return { svc: new HealthService(checks, logger as never, 50), logger };
}

describe('HealthService', () => {
  it('reports ok when every check passes', async () => {
    const { svc } = service([
      { name: 'database', check: async () => {} },
      { name: 'redis', check: async () => {} },
    ]);
    expect(await svc.readiness()).toEqual({
      status: 'ok',
      checks: { database: 'ok', redis: 'ok' },
    });
  });

  it('reports the failing check without exposing the error', async () => {
    const { svc, logger } = service([
      { name: 'database', check: async () => {} },
      {
        name: 'redis',
        check: async () => {
          throw new Error('connect ECONNREFUSED secret-host');
        },
      },
    ]);
    const result = await svc.readiness();
    expect(result).toEqual({ status: 'fail', checks: { database: 'ok', redis: 'fail' } });
    expect(JSON.stringify(result)).not.toContain('secret-host');
    expect(logger.warn).toHaveBeenCalled();
  });

  it('fails a check that exceeds the timeout', async () => {
    const { svc } = service([{ name: 'slow', check: () => new Promise(() => {}) }]);
    expect((await svc.readiness()).checks).toEqual({ slow: 'fail' });
  });
});

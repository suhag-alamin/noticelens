import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { MetricsService } from './metrics.service';
import { startMetricsServer } from './metrics-server';

function get(port: number, path: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    request({ host: '127.0.0.1', port, path }, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
    })
      .on('error', reject)
      .end();
  });
}

describe('metrics', () => {
  const servers: Array<{ close: () => Promise<void> }> = [];
  afterEach(async () => {
    await Promise.all(servers.splice(0).map((s) => s.close()));
  });

  it('records http durations by method, route and status', async () => {
    const metrics = new MetricsService();
    metrics.observeHttp({ method: 'GET', route: '/api/v1/health/live', status: 200 }, 0.012);
    const text = await metrics.registry.metrics();
    expect(text).toContain('http_request_duration_seconds_bucket');
    expect(text).toContain('route="/api/v1/health/live"');
    expect(text).toContain('status="200"');
  });

  it('serves the registry only on /metrics', async () => {
    const metrics = new MetricsService();
    const server = await startMetricsServer(metrics.registry, '127.0.0.1', 0);
    servers.push(server);
    const port = (server.address() as AddressInfo).port;

    const ok = await get(port, '/metrics');
    expect(ok.status).toBe(200);
    expect(ok.body).toContain('process_cpu_user_seconds_total');
    expect((await get(port, '/')).status).toBe(404);
    expect((await get(port, '/api/v1/health/live')).status).toBe(404);
  });
});

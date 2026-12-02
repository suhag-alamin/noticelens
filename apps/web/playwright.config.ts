import { defineConfig, devices } from '@playwright/test';

try {
  process.loadEnvFile('../../.env');
} catch {
  // CI provides the environment directly
}
if (!process.env['NODE_ENV']) Reflect.deleteProperty(process.env, 'NODE_ENV');

const WEB_PORT = 3100;
const API_PORT = 4100;
const API_METRICS_PORT = 9564;
const WORKER_METRICS_PORT = 9565;
const QUEUE_PREFIX = 'noticelens-e2e';
const WEB_URL = `http://localhost:${WEB_PORT}`;
const API_URL = `http://localhost:${API_PORT}`;

const apiEnv = {
  NODE_ENV: 'production',
  PORT: String(API_PORT),
  HOST: '127.0.0.1',
  APP_URL: WEB_URL,
  BETTER_AUTH_SECRET: 'e2e-only-secret-e2e-only-secret-e2e-only',
  AUTH_IP_RATE_LIMIT: '1000',
  TRUST_PROXY: 'loopback',
  QUEUE_PREFIX,
  METRICS_PORT: String(API_METRICS_PORT),
  LOG_LEVEL: 'warn',
  GOOGLE_CLIENT_ID: '',
  GOOGLE_CLIENT_SECRET: '',
};

const workerEnv = {
  NODE_ENV: 'production',
  QUEUE_PREFIX,
  METRICS_PORT: String(WORKER_METRICS_PORT),
  LOG_LEVEL: 'warn',
  MAIL_TRANSPORT: 'smtp',
};

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env['CI']),
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? 'github' : 'list',
  use: { baseURL: WEB_URL, trace: 'on-first-retry' },
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    {
      name: 'desktop',
      dependencies: ['setup'],
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'mobile',
      dependencies: ['setup'],
      use: { ...devices['Desktop Chrome'], viewport: { width: 375, height: 812 } },
    },
  ],
  webServer: [
    {
      command:
        'pnpm --filter @noticelens/api build && node --env-file-if-exists=../../.env dist/main.js',
      cwd: '../api',
      env: apiEnv,
      url: `${API_URL}/api/v1/health/live`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command:
        'pnpm --filter @noticelens/worker build && node --env-file-if-exists=../../.env dist/main.js',
      cwd: '../worker',
      env: workerEnv,
      url: `http://127.0.0.1:${WORKER_METRICS_PORT}/metrics`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `NEXT_PUBLIC_FORCE_STATES=1 API_URL=${API_URL} pnpm build && API_URL=${API_URL} pnpm exec next start -p ${WEB_PORT}`,
      env: { NODE_ENV: 'production' },
      url: WEB_URL,
      reuseExistingServer: !process.env['CI'],
      timeout: 240_000,
    },
  ],
});

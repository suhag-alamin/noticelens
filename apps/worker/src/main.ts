import { createWorkerApp } from './app';
import { ConfigError, loadEnv } from './config/env';
import { WorkerHost } from './jobs/worker-host';
import { createLogger } from './logger/logger';

const SIGNALS = ['SIGTERM', 'SIGINT'] as const;

async function bootstrap(): Promise<void> {
  const env = loadEnv(process.env);
  const logger = createLogger({ level: env.LOG_LEVEL });
  const app = await createWorkerApp(env, logger);
  const host = app.get(WorkerHost);

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) {
      logger.warn({ signal }, 'second signal received, exiting immediately');
      process.exit(1);
    }
    shuttingDown = true;
    logger.info({ signal }, 'shutdown requested');
    try {
      await app.close();
      process.exit(host.didDrainTimeOut ? 1 : 0);
    } catch (err) {
      logger.error({ err }, 'shutdown failed');
      process.exit(1);
    }
  };

  for (const signal of SIGNALS) {
    process.on(signal, () => void shutdown(signal));
  }
}

bootstrap().catch((error: unknown) => {
  const message = error instanceof ConfigError ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exit(1);
});

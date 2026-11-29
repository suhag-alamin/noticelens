import { createApp } from './app';
import { ConfigError, loadEnv } from './config/env';
import { createLogger } from './logger/logger';

async function bootstrap(): Promise<void> {
  const env = loadEnv(process.env);
  const logger = createLogger({ level: env.LOG_LEVEL });
  const app = await createApp(env, logger);
  await app.listen({ port: env.PORT, host: env.HOST });
}

bootstrap().catch((error: unknown) => {
  const message = error instanceof ConfigError ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exit(1);
});

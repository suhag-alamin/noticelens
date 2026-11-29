import { type INestApplicationContext, type Provider } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { Logger } from 'pino';
import { WorkerModule } from './app.module';
import type { Env } from './config/env';
import { PinoLoggerService } from './logger/logger';

export function createWorkerApp(
  env: Env,
  logger: Logger,
  extraHandlers: Provider[] = [],
): Promise<INestApplicationContext> {
  return NestFactory.createApplicationContext(WorkerModule.register(env, logger, extraHandlers), {
    logger: new PinoLoggerService(logger),
    abortOnError: false,
  });
}

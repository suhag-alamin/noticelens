import type { IncomingMessage } from 'node:http';
import multipart from '@fastify/multipart';
import { UPLOAD_MAX_BYTES } from '@noticelens/shared';
import { LogController } from 'fastify';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { Logger } from 'pino';
import { AppModule } from './app.module';
import { AuthHttp } from './auth/auth.module';
import type { Env } from './config/env';
import { PinoLoggerService, resolveRequestId } from './logger/logger';
import { MetricsService } from './metrics/metrics.service';

export const API_PREFIX = 'api/v1';
export const DOCS_PATH = 'api/docs';
const REQUEST_ID_HEADER = 'x-request-id';
const BODY_LIMIT_BYTES = 1_048_576;

function parseTrustProxy(value: string | undefined): string[] | false {
  if (!value) return false;
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function createAdapter(env: Env, logger: Logger): FastifyAdapter {
  return new FastifyAdapter({
    loggerInstance: logger,
    genReqId: (req: IncomingMessage) => resolveRequestId(req.headers[REQUEST_ID_HEADER]),
    logController: new LogController({ requestIdLogLabel: 'requestId' }),
    trustProxy: parseTrustProxy(env.TRUST_PROXY),
    forceCloseConnections: 'idle',
    bodyLimit: BODY_LIMIT_BYTES,
  });
}

export function configureApp(app: NestFastifyApplication, env: Env): void {
  app.setGlobalPrefix(API_PREFIX);
  app.enableShutdownHooks();

  const metrics = app.get(MetricsService);
  const fastify = app.getHttpAdapter().getInstance();

  fastify.addHook('onSend', async (request, reply) => {
    reply.header(REQUEST_ID_HEADER, request.id);
  });
  fastify.addHook('onResponse', async (request, reply) => {
    metrics.observeHttp(
      {
        method: request.method,
        route: request.routeOptions.url ?? 'unmatched',
        status: reply.statusCode,
      },
      reply.elapsedTime / 1000,
    );
  });

  app.get(AuthHttp).register(fastify);
  void fastify.register(multipart, { limits: { fileSize: UPLOAD_MAX_BYTES, files: 1, fields: 5 } });

  if (env.NODE_ENV === 'development') {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().setTitle('NoticeLens API').setVersion('1').build(),
    );
    SwaggerModule.setup(DOCS_PATH, app, document);
  }
}

export async function createApp(env: Env, logger: Logger): Promise<NestFastifyApplication> {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule.register(env, logger),
    createAdapter(env, logger),
    { logger: new PinoLoggerService(logger), abortOnError: false, rawBody: true },
  );
  configureApp(app, env);
  return app;
}

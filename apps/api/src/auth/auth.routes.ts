import type { FastifyInstance } from 'fastify';
import { toWebHeaders } from './auth-http';
import type { Auth } from './auth.factory';

const SKIPPED_RESPONSE_HEADERS = new Set([
  'set-cookie',
  'content-length',
  'transfer-encoding',
  'connection',
]);

export function registerAuthRoutes(fastify: FastifyInstance, auth: Auth, appUrl: string): void {
  fastify.route({
    method: ['GET', 'POST'],
    url: '/api/auth/*',
    handler: async (request, reply) => {
      const headers = toWebHeaders(request);
      headers.delete('content-length');
      const init: RequestInit = { method: request.method, headers };
      if (request.method === 'POST' && request.body !== undefined && request.body !== null) {
        headers.set('content-type', 'application/json');
        init.body = JSON.stringify(request.body);
      }

      const response = await auth.handler(new Request(new URL(request.url, appUrl), init));

      reply.status(response.status);
      response.headers.forEach((value, name) => {
        if (!SKIPPED_RESPONSE_HEADERS.has(name)) reply.header(name, value);
      });
      const cookies = response.headers.getSetCookie();
      if (cookies.length > 0) reply.header('set-cookie', cookies);
      return reply.send(await response.text());
    },
  });
}

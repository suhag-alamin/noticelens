import type { FastifyRequest } from 'fastify';

export function toWebHeaders(request: Pick<FastifyRequest, 'headers' | 'ip'>): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (value === undefined) continue;
    headers.set(name, Array.isArray(value) ? value.join(', ') : value);
  }
  headers.set('x-forwarded-for', request.ip);
  return headers;
}

export function errorBody(code: string, message: string, requestId: string): { error: object } {
  return { error: { code, message, requestId } };
}

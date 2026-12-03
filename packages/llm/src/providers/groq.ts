import Groq from 'groq-sdk';
import { ProviderError } from '../errors';
import type { Provider, ProviderRequest, ProviderResponse } from '../types';
import { combineSignals, isAbortLike, mapHttpStatus, parseRetryAfterSeconds } from './errors';

export interface GroqCallArgs {
  model: string;
  system: string;
  user: string;
  jsonSchema: Record<string, unknown> | undefined;
  maxOutputTokens: number;
  timeoutMs: number;
  signal: AbortSignal | undefined;
}

export interface GroqRawResponse {
  text: string;
  tokensIn: number;
  tokensOut: number;
  truncated?: boolean;
}

export interface GroqTransport {
  generate(args: GroqCallArgs): Promise<GroqRawResponse>;
  stream(args: GroqCallArgs): AsyncIterable<string>;
}

export const GROQ_SCHEMA_NAME = 'response';

export function mapGroqError(error: unknown): ProviderError {
  if (error instanceof ProviderError) {
    return error;
  }
  if (error instanceof Groq.APIConnectionTimeoutError || isAbortLike(error)) {
    return new ProviderError('timeout', 'Groq request timed out', { provider: 'groq' });
  }
  if (error instanceof Groq.APIError && error.status !== undefined) {
    const retryAfterMs = parseRetryAfterSeconds(error.headers?.get('retry-after'));
    return mapHttpStatus('groq', error.status, error.message, retryAfterMs);
  }
  const message = error instanceof Error ? error.message : 'Unknown Groq error';
  return new ProviderError('server', message, { provider: 'groq' });
}

export function createGroqTransport(apiKey: string): GroqTransport {
  const client = new Groq({ apiKey, maxRetries: 0 });
  const messages = (args: GroqCallArgs) => [
    { role: 'system' as const, content: args.system },
    { role: 'user' as const, content: args.user },
  ];
  const options = (args: GroqCallArgs) => ({
    timeout: args.timeoutMs,
    ...(args.signal ? { signal: args.signal } : {}),
  });
  return {
    async generate(args) {
      const response = await client.chat.completions.create(
        {
          model: args.model,
          messages: messages(args),
          max_completion_tokens: args.maxOutputTokens,
          ...(args.jsonSchema
            ? {
                response_format: {
                  type: 'json_schema' as const,
                  json_schema: { name: GROQ_SCHEMA_NAME, strict: false, schema: args.jsonSchema },
                },
              }
            : {}),
        },
        options(args),
      );
      return {
        text: response.choices[0]?.message?.content ?? '',
        tokensIn: response.usage?.prompt_tokens ?? 0,
        tokensOut: response.usage?.completion_tokens ?? 0,
        ...(response.choices[0]?.finish_reason === 'length' ? { truncated: true } : {}),
      };
    },
    async *stream(args) {
      const response = await client.chat.completions.create(
        {
          model: args.model,
          messages: messages(args),
          max_completion_tokens: args.maxOutputTokens,
          stream: true,
        },
        options(args),
      );
      for await (const chunk of response) {
        const delta = chunk.choices[0]?.delta?.content;
        if (delta) {
          yield delta;
        }
      }
    },
  };
}

export interface GroqProviderOptions {
  model: string;
  transport: GroqTransport;
}

export class GroqProvider implements Provider {
  readonly name = 'groq' as const;
  readonly model: string;
  private readonly transport: GroqTransport;

  constructor(options: GroqProviderOptions) {
    this.model = options.model;
    this.transport = options.transport;
  }

  private args(request: ProviderRequest): GroqCallArgs {
    return {
      model: this.model,
      system: request.system,
      user: request.user,
      jsonSchema: request.jsonSchema,
      maxOutputTokens: request.maxOutputTokens,
      timeoutMs: request.timeoutMs,
      signal: combineSignals(request.timeoutMs, request.signal),
    };
  }

  async generate(request: ProviderRequest): Promise<ProviderResponse> {
    try {
      return await this.transport.generate(this.args(request));
    } catch (error) {
      throw mapGroqError(error);
    }
  }

  async *stream(request: ProviderRequest): AsyncIterable<string> {
    try {
      yield* this.transport.stream(this.args(request));
    } catch (error) {
      throw mapGroqError(error);
    }
  }
}

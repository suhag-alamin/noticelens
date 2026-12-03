import { ApiError, GoogleGenAI } from '@google/genai';
import { ProviderError } from '../errors';
import type { Provider, ProviderRequest, ProviderResponse } from '../types';
import { combineSignals, isAbortLike, mapHttpStatus, parseRetryDelayFromMessage } from './errors';

export interface GeminiCallArgs {
  model: string;
  system: string;
  user: string;
  jsonSchema: Record<string, unknown> | undefined;
  maxOutputTokens: number;
  timeoutMs: number;
  signal: AbortSignal;
}

export interface GeminiRawResponse {
  text: string;
  tokensIn: number;
  tokensOut: number;
  truncated?: boolean;
}

export interface GeminiTransport {
  generate(args: GeminiCallArgs): Promise<GeminiRawResponse>;
  stream(args: GeminiCallArgs): AsyncIterable<string>;
}

export function mapGeminiError(error: unknown): ProviderError {
  if (error instanceof ProviderError) {
    return error;
  }
  if (error instanceof ApiError) {
    return mapHttpStatus('gemini', error.status, error.message, parseRetryDelayFromMessage(error.message));
  }
  if (isAbortLike(error)) {
    return new ProviderError('timeout', 'Gemini request timed out', { provider: 'gemini' });
  }
  const message = error instanceof Error ? error.message : 'Unknown Gemini error';
  return new ProviderError('server', message, { provider: 'gemini' });
}

export function createGeminiTransport(apiKey: string): GeminiTransport {
  const ai = new GoogleGenAI({ apiKey });
  const config = (args: GeminiCallArgs) => ({
    systemInstruction: args.system,
    maxOutputTokens: args.maxOutputTokens,
    abortSignal: args.signal,
    httpOptions: { timeout: args.timeoutMs, retryOptions: { attempts: 1 } },
    ...(args.jsonSchema
      ? { responseMimeType: 'application/json', responseJsonSchema: args.jsonSchema }
      : {}),
  });
  return {
    async generate(args) {
      const response = await ai.models.generateContent({
        model: args.model,
        contents: args.user,
        config: config(args),
      });
      return {
        text: response.text ?? '',
        tokensIn: response.usageMetadata?.promptTokenCount ?? 0,
        tokensOut: response.usageMetadata?.candidatesTokenCount ?? 0,
        ...(String(response.candidates?.[0]?.finishReason) === 'MAX_TOKENS' ? { truncated: true } : {}),
      };
    },
    async *stream(args) {
      const response = await ai.models.generateContentStream({
        model: args.model,
        contents: args.user,
        config: config(args),
      });
      for await (const chunk of response) {
        if (chunk.text) {
          yield chunk.text;
        }
      }
    },
  };
}

export interface GeminiProviderOptions {
  model: string;
  transport: GeminiTransport;
}

export class GeminiProvider implements Provider {
  readonly name = 'gemini' as const;
  readonly model: string;
  private readonly transport: GeminiTransport;

  constructor(options: GeminiProviderOptions) {
    this.model = options.model;
    this.transport = options.transport;
  }

  private args(request: ProviderRequest): GeminiCallArgs {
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
      throw mapGeminiError(error);
    }
  }

  async *stream(request: ProviderRequest): AsyncIterable<string> {
    try {
      yield* this.transport.stream(this.args(request));
    } catch (error) {
      throw mapGeminiError(error);
    }
  }
}

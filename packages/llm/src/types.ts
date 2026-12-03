import type { z } from 'zod';

export type Priority = 'interactive' | 'background';
export type ProviderName = 'gemini' | 'groq' | 'fake';
export type CacheScope = 'global' | 'workspace';
export type CallStatus = 'ok' | 'error' | 'fallback';

export interface PromptDocument {
  id: string;
  text: string;
}

export interface PromptInput {
  variables?: Readonly<Record<string, string>>;
  documents?: readonly PromptDocument[];
}

export interface GenerateRequest<T> {
  task: string;
  promptVersion: string;
  input: PromptInput;
  schema: z.ZodType<T>;
  maxOutputTokens: number;
  priority: Priority;
  workspaceId: string | null;
  cacheScope: CacheScope;
  signal?: AbortSignal;
}

export interface StreamRequest {
  task: string;
  promptVersion: string;
  input: PromptInput;
  maxOutputTokens: number;
  priority: Priority;
  workspaceId: string | null;
  signal?: AbortSignal;
}

export interface GenerateResult<T> {
  data: T;
  provider: string;
  model: string;
  tokensIn: number;
  tokensOut: number;
  latencyMs: number;
  cached: boolean;
}

export interface StreamResult {
  provider: string;
  model: string;
  chunks: AsyncIterable<string>;
}

export interface ProviderRequest {
  task: string;
  inputHash: string;
  system: string;
  user: string;
  jsonSchema?: Record<string, unknown>;
  maxOutputTokens: number;
  timeoutMs: number;
  signal?: AbortSignal;
}

export interface ProviderResponse {
  text: string;
  tokensIn: number;
  tokensOut: number;
  truncated?: boolean;
}

export interface Provider {
  readonly name: ProviderName;
  readonly model: string;
  generate(request: ProviderRequest): Promise<ProviderResponse>;
  stream(request: ProviderRequest): AsyncIterable<string>;
}

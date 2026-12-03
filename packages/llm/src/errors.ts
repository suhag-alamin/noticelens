export type ProviderErrorKind = 'rate_limit' | 'server' | 'timeout' | 'invalid' | 'auth';

export interface ProviderErrorOptions {
  status?: number;
  retryAfterMs?: number;
  provider?: string;
}

export class ProviderError extends Error {
  readonly kind: ProviderErrorKind;
  readonly status: number | undefined;
  readonly retryAfterMs: number | undefined;
  readonly provider: string | undefined;

  constructor(kind: ProviderErrorKind, message: string, options: ProviderErrorOptions = {}) {
    super(message);
    this.name = 'ProviderError';
    this.kind = kind;
    this.status = options.status;
    this.retryAfterMs = options.retryAfterMs;
    this.provider = options.provider;
  }
}

export function isRetryableKind(kind: ProviderErrorKind): boolean {
  return kind === 'rate_limit' || kind === 'server' || kind === 'timeout';
}

export class QuotaExhausted extends Error {
  readonly provider: string;
  readonly retryAfterMs: number;

  constructor(provider: string, retryAfterMs: number) {
    super(`Quota exhausted for ${provider}`);
    this.name = 'QuotaExhausted';
    this.provider = provider;
    this.retryAfterMs = retryAfterMs;
  }
}

export class QuotaImpossible extends Error {
  readonly provider: string;

  constructor(provider: string) {
    super(`Request exceeds the quota capacity of ${provider}`);
    this.name = 'QuotaImpossible';
    this.provider = provider;
  }
}

export class LlmInputTooLarge extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LlmInputTooLarge';
  }
}

export class QuotaDeferred extends Error {
  readonly retryAfterMs: number;

  constructor(retryAfterMs: number) {
    super(`LLM quota deferred for ${retryAfterMs} ms`);
    this.name = 'QuotaDeferred';
    this.retryAfterMs = retryAfterMs;
  }
}

export class LlmOutputInvalid extends Error {
  readonly task: string;
  readonly truncated: boolean;

  constructor(task: string, message: string, truncated = false) {
    super(message);
    this.name = 'LlmOutputInvalid';
    this.task = task;
    this.truncated = truncated;
  }
}

export class LlmAborted extends Error {
  constructor() {
    super('LLM call was aborted by the caller');
    this.name = 'LlmAborted';
  }
}

export class LlmDisabled extends Error {
  constructor() {
    super('LLM calls are disabled');
    this.name = 'LlmDisabled';
  }
}

export class LlmUnavailable extends Error {
  constructor(message = 'No LLM provider is available') {
    super(message);
    this.name = 'LlmUnavailable';
  }
}

export class CassetteMiss extends Error {
  readonly key: string;

  constructor(key: string) {
    super(`No cassette recorded for ${key}`);
    this.name = 'CassetteMiss';
    this.key = key;
  }
}

export class LlmInvalidRequest extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LlmInvalidRequest';
  }
}

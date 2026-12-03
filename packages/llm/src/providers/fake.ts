import { ProviderError } from '../errors';
import type { Provider, ProviderName, ProviderRequest, ProviderResponse } from '../types';

export type Fixture = string | ((request: ProviderRequest) => string);

export interface FakeBehavior {
  failWith?: ProviderError;
  delayMs?: number;
  rateLimitedUntil?: number;
  retryAfterMs?: number;
  truncate?: boolean;
}

export interface FakeProviderOptions {
  name?: ProviderName;
  model?: string;
  fixtures?: Readonly<Record<string, Fixture>>;
  behavior?: FakeBehavior;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

const CHARS_PER_TOKEN = 4;

export class FakeProvider implements Provider {
  readonly name: ProviderName;
  readonly model: string;
  private readonly fixtures: Readonly<Record<string, Fixture>>;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private behavior: FakeBehavior;
  private callCount = 0;

  constructor(options: FakeProviderOptions = {}) {
    this.name = options.name ?? 'fake';
    this.model = options.model ?? 'fake-model';
    this.fixtures = options.fixtures ?? {};
    this.behavior = options.behavior ?? {};
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  get calls(): number {
    return this.callCount;
  }

  configure(behavior: FakeBehavior): void {
    this.behavior = behavior;
  }

  private async prepare(request: ProviderRequest): Promise<string> {
    this.callCount += 1;
    if (this.behavior.delayMs) {
      await this.sleep(this.behavior.delayMs);
    }
    const { rateLimitedUntil, retryAfterMs, failWith } = this.behavior;
    if (rateLimitedUntil !== undefined && this.now() < rateLimitedUntil) {
      throw new ProviderError('rate_limit', 'Fake rate limit', {
        status: 429,
        provider: this.name,
        ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
      });
    }
    if (failWith) {
      throw failWith;
    }
    return this.resolveFixture(request);
  }

  private resolveFixture(request: ProviderRequest): string {
    const fixture = this.fixtures[`${request.task}:${request.inputHash}`] ?? this.fixtures[request.task];
    if (fixture === undefined) {
      throw new ProviderError('invalid', `No fixture for ${request.task}`, { provider: this.name });
    }
    return typeof fixture === 'function' ? fixture(request) : fixture;
  }

  async generate(request: ProviderRequest): Promise<ProviderResponse> {
    const text = await this.prepare(request);
    return {
      text,
      tokensIn: Math.ceil((request.system.length + request.user.length) / CHARS_PER_TOKEN),
      tokensOut: Math.ceil(text.length / CHARS_PER_TOKEN),
      ...(this.behavior.truncate ? { truncated: true } : {}),
    };
  }

  async *stream(request: ProviderRequest): AsyncIterable<string> {
    const text = await this.prepare(request);
    for (const part of text.split(/(?<=\s)/)) {
      yield part;
    }
  }
}

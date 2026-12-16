import { join } from 'node:path';
import {
  QuotaScheduler,
  createLlmGateway,
  createMemoryCassetteStore,
  createMemoryQuotaStore,
  createPromptRegistry,
  parseLlmConfig,
  type CallLogEntry,
  type Provider,
  type ProviderRequest,
  type ProviderResponse,
} from '@noticelens/llm';
import type { ChatLlm } from '../../src/chat/chat-llm';

const LIMITS = { rpm: 100_000, tpm: 100_000_000, rpd: 1_000_000 };
const PROMPTS_DIR = join(__dirname, '..', '..', '..', '..', 'packages', 'llm', 'prompts');

export class ScriptedProvider implements Provider {
  readonly name = 'gemini' as const;
  readonly model = 'scripted';
  readonly requests: ProviderRequest[] = [];
  closed = 0;
  answer = '';
  gateAfterFirstPart: Promise<void> | null = null;

  async generate(): Promise<ProviderResponse> {
    throw new Error('chat only streams');
  }

  async *stream(request: ProviderRequest): AsyncIterable<string> {
    this.requests.push(request);
    const parts = this.answer.split(/(?<=\s)/);
    try {
      for (const [index, part] of parts.entries()) {
        yield part;
        if (index === 0 && this.gateAfterFirstPart) await this.gateAfterFirstPart;
        if (request.signal?.aborted) throw new Error('request aborted');
      }
    } finally {
      this.closed += 1;
    }
  }
}

export interface FakeChat {
  llm: ChatLlm;
  provider: ScriptedProvider;
  calls: CallLogEntry[];
}

export function createFakeChat(): FakeChat {
  const provider = new ScriptedProvider();
  const calls: CallLogEntry[] = [];
  const config = parseLlmConfig({
    mode: 'fake',
    enabled: true,
    cassetteDir: 'unused',
    promptsDir: PROMPTS_DIR,
    providers: [{ name: 'gemini', apiKey: 'k', model: 'scripted', limits: LIMITS }],
  });
  const gateway = createLlmGateway({
    config,
    providers: [{ provider, limits: LIMITS }],
    cache: { get: async () => null, set: async () => undefined },
    callLog: { record: async (entry) => void calls.push(entry) },
    quota: new QuotaScheduler(createMemoryQuotaStore(), {
      interactiveReserve: 0.2,
      backgroundMaxWaitMs: 0,
      workspaceShare: 1,
      systemShare: 1,
    }),
    prompts: createPromptRegistry(PROMPTS_DIR),
    cassettes: createMemoryCassetteStore(),
    report: () => undefined,
  });
  return { llm: { stream: (request) => gateway.stream(request) }, provider, calls };
}

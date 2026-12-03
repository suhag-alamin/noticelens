import type { LlmConfig } from './config';
import type { ProviderSlot } from './gateway';
import { GeminiProvider, createGeminiTransport } from './providers/gemini';
import { GroqProvider, createGroqTransport } from './providers/groq';

export function createLiveProviders(config: LlmConfig): ProviderSlot[] {
  return config.providers.map((entry) => ({
    limits: entry.limits,
    provider:
      entry.name === 'gemini'
        ? new GeminiProvider({ model: entry.model, transport: createGeminiTransport(entry.apiKey) })
        : new GroqProvider({ model: entry.model, transport: createGroqTransport(entry.apiKey) }),
  }));
}

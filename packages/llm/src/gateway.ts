import { createHash } from 'node:crypto';
import type { z } from 'zod';
import { abortableSleep, throwIfAborted } from './abort';
import { CircuitBreaker } from './breaker';
import { buildCacheKey, normalizeInput } from './cache';
import type { CacheStore } from './cache';
import { recordSafely } from './call-log';
import type { CallLog, CallLogEntry, ErrorReporter } from './call-log';
import type { CassetteEntry, CassetteStore } from './cassettes';
import type { LlmConfig, QuotaLimits } from './config';
import {
  LlmDisabled,
  LlmAborted,
  LlmInputTooLarge,
  LlmInvalidRequest,
  LlmOutputInvalid,
  LlmUnavailable,
  ProviderError,
  QuotaDeferred,
  QuotaExhausted,
  QuotaImpossible,
  isRetryableKind,
} from './errors';
import { buildSystemPrompt, buildUserMessage } from './prompts/builder';
import type { PromptRegistry } from './prompts/registry';
import type { QuotaScheduler } from './quota';
import { defaultRetryDeps, withRetry } from './retry';
import type { RetryDeps } from './retry';
import { generateStructured, parseStructured, toJsonSchema } from './structured';
import type {
  CallStatus,
  GenerateRequest,
  GenerateResult,
  Priority,
  PromptInput,
  Provider,
  ProviderRequest,
  ProviderResponse,
  StreamRequest,
  StreamResult,
} from './types';

const CHARS_PER_TOKEN = 3;
const DEFAULT_DEFER_MS = 60_000;
const MIN_DEFER_MS = 1_000;
const MAX_DEFER_MS = 3_600_000;
const CACHE_PROVIDER = 'cache';
const MAX_DOCUMENTS = 50;
const MAX_DOCUMENT_CHARS = 200_000;
const MAX_PROMPT_CHARS = 400_000;
const MAX_OUTPUT_TOKENS = 32_768;
const WORKSPACE_CACHE_TTL_SECONDS = 30 * 86_400;

export interface ProviderSlot {
  provider: Provider;
  limits: QuotaLimits;
}

export interface LlmGatewayDeps {
  config: LlmConfig;
  providers: readonly ProviderSlot[];
  cache: CacheStore;
  callLog: CallLog;
  quota: QuotaScheduler;
  prompts: PromptRegistry;
  cassettes: CassetteStore;
  report: ErrorReporter;
  now?: () => number;
  retryDeps?: RetryDeps;
}

export interface LlmGateway {
  generate<T>(request: GenerateRequest<T>): Promise<GenerateResult<T>>;
  stream(request: StreamRequest): Promise<StreamResult>;
}

interface Failure {
  slot: ProviderSlot;
  retryAfterMs: number | undefined;
  deferrable: boolean;
  code: string;
}

interface PreparedCall {
  system: string;
  user: string;
  cacheKey: string;
  inputHash: string;
  jsonSchema: Record<string, unknown> | undefined;
  estimatedTokens: number;
}

interface CallBase {
  task: string;
  promptVersion: string;
  workspaceId: string | null;
  signal?: AbortSignal;
}

interface OpenedStream {
  iterator: AsyncIterator<string>;
  first: IteratorResult<string>;
}

const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');

const WORKSPACE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertWorkspaceId(workspaceId: string | null): void {
  if (workspaceId !== null && !WORKSPACE_ID.test(workspaceId)) {
    throw new LlmInvalidRequest('workspaceId must be a uuid or null');
  }
}

function assertWithinLimits(input: PromptInput, maxOutputTokens: number): void {
  if (!Number.isInteger(maxOutputTokens) || maxOutputTokens < 1 || maxOutputTokens > MAX_OUTPUT_TOKENS) {
    throw new LlmInputTooLarge(`maxOutputTokens must be an integer between 1 and ${MAX_OUTPUT_TOKENS}`);
  }
  const documents = input.documents ?? [];
  if (documents.length > MAX_DOCUMENTS) {
    throw new LlmInputTooLarge(`At most ${MAX_DOCUMENTS} documents are allowed per call`);
  }
  if (documents.some((doc) => doc.text.length > MAX_DOCUMENT_CHARS)) {
    throw new LlmInputTooLarge(`A document exceeds ${MAX_DOCUMENT_CHARS} characters`);
  }
}

function logFields(base: CallBase, fields: Pick<CallLogEntry, 'provider' | 'model' | 'status'> & Partial<CallLogEntry>) {
  return {
    workspaceId: base.workspaceId,
    task: base.task,
    promptVersion: base.promptVersion,
    tokensIn: 0,
    tokensOut: 0,
    latencyMs: 0,
    cached: false,
    errorCode: null,
    ...fields,
  } satisfies CallLogEntry;
}

export function createLlmGateway(deps: LlmGatewayDeps): LlmGateway {
  const { config, providers, report } = deps;
  const now = deps.now ?? Date.now;
  const retryDeps = deps.retryDeps ?? defaultRetryDeps;
  const retryPolicy = config.retry;
  const breakers = new Map<string, CircuitBreaker>(
    providers.map((slot) => [slot.provider.name, new CircuitBreaker(config.breaker, now)]),
  );
  const primary = providers[0];
  const primaryModel = primary?.provider.model ?? 'none';

  const breakerFor = (provider: Provider): CircuitBreaker => {
    const breaker = breakers.get(provider.name);
    if (!breaker) {
      throw new Error(`No breaker for ${provider.name}`);
    }
    return breaker;
  };

  const logCall = (entry: CallLogEntry): Promise<void> => recordSafely(deps.callLog, entry, report);

  const logFailure = (base: CallBase, failure: Failure): Promise<void> =>
    logCall(
      logFields(base, {
        provider: failure.slot.provider.name,
        model: failure.slot.provider.model,
        status: 'error',
        errorCode: failure.code,
      }),
    );

  const timeoutFor = (priority: Priority): number =>
    priority === 'interactive' ? config.timeoutMs.interactive : config.timeoutMs.background;

  async function prepare(
    task: string,
    promptVersion: string,
    input: PromptInput,
    maxOutputTokens: number,
    schema?: z.ZodType,
    scopedWorkspaceId: string | null = null,
  ): Promise<PreparedCall> {
    assertWithinLimits(input, maxOutputTokens);
    const template = await deps.prompts.load(task, promptVersion);
    const system = buildSystemPrompt(template.body);
    const user = buildUserMessage(input);
    if (system.length + user.length > MAX_PROMPT_CHARS) {
      throw new LlmInputTooLarge(`Prompt exceeds ${MAX_PROMPT_CHARS} characters`);
    }
    const jsonSchema = schema ? toJsonSchema(schema) : undefined;
    return {
      system,
      user,
      jsonSchema,
      cacheKey: buildCacheKey({
        task,
        promptVersion,
        model: primaryModel,
        input,
        promptHash: sha256(system),
        workspaceId: scopedWorkspaceId,
        ...(jsonSchema ? { schemaHash: sha256(JSON.stringify(jsonSchema)) } : {}),
      }),
      inputHash: sha256(JSON.stringify(normalizeInput(input))),
      estimatedTokens: Math.ceil((system.length + user.length) / CHARS_PER_TOKEN) + maxOutputTokens,
    };
  }

  const providerRequest = (
    task: string,
    prepared: PreparedCall,
    maxOutputTokens: number,
    priority: Priority,
    signal: AbortSignal | undefined,
  ): ProviderRequest => ({
    task,
    inputHash: prepared.inputHash,
    system: prepared.system,
    user: prepared.user,
    maxOutputTokens,
    timeoutMs: timeoutFor(priority),
    ...(signal ? { signal } : {}),
    ...(prepared.jsonSchema ? { jsonSchema: prepared.jsonSchema } : {}),
  });

  function classify(slot: ProviderSlot, error: unknown): Failure | null {
    if (error instanceof QuotaExhausted) {
      return { slot, retryAfterMs: error.retryAfterMs, deferrable: true, code: 'quota_exhausted' };
    }
    if (error instanceof QuotaImpossible) {
      return { slot, retryAfterMs: undefined, deferrable: false, code: 'quota_impossible' };
    }
    if (error instanceof ProviderError) {
      return { slot, retryAfterMs: error.retryAfterMs, deferrable: error.kind === 'rate_limit', code: error.kind };
    }
    return null;
  }

  function exhaustedError(priority: Priority, failures: readonly Failure[]): Error {
    const canDefer = priority === 'background' && failures.length > 0 && failures.every((f) => f.deferrable);
    if (!canDefer) {
      return new LlmUnavailable();
    }
    const delays = failures.map((f) => f.retryAfterMs).filter((ms): ms is number => ms !== undefined && ms > 0);
    const delay = delays.length > 0 ? Math.min(...delays) : DEFAULT_DEFER_MS;
    return new QuotaDeferred(Math.min(MAX_DEFER_MS, Math.max(MIN_DEFER_MS, delay)));
  }

  async function runWithFailover<R>(
    priority: Priority,
    attempt: (slot: ProviderSlot) => Promise<R>,
    base: CallBase,
  ): Promise<{ result: R; slot: ProviderSlot }> {
    const failures: Failure[] = [];
    for (const slot of providers) {
      const breaker = breakerFor(slot.provider);
      const permit = breaker.acquire();
      if (!permit) {
        const failure = { slot, retryAfterMs: breaker.retryAfterMs(), deferrable: true, code: 'breaker_open' };
        failures.push(failure);
        await logFailure(base, failure);
        continue;
      }
      try {
        return { result: await attempt(slot), slot };
      } catch (error) {
        const failure =
          error instanceof LlmOutputInvalid
            ? { slot, retryAfterMs: undefined, deferrable: false, code: error.truncated ? 'truncated' : 'output_invalid' }
            : error instanceof LlmAborted
              ? { slot, retryAfterMs: undefined, deferrable: false, code: 'aborted' }
              : classify(slot, error);
        if (!failure) {
          throw error;
        }
        await logFailure(base, failure);
        if (error instanceof LlmOutputInvalid || error instanceof LlmAborted) {
          throw error;
        }
        failures.push(failure);
      } finally {
        breaker.release(permit);
      }
    }
    throw exhaustedError(priority, failures);
  }

  async function guarded<R>(
    slot: ProviderSlot,
    prepared: PreparedCall,
    priority: Priority,
    workspaceId: string | null,
    signal: AbortSignal | undefined,
    call: () => Promise<R>,
  ): Promise<R> {
    const breaker = breakerFor(slot.provider);
    try {
      const result = await withRetry(
        async () => {
          throwIfAborted(signal);
          await deps.quota.acquire({
            provider: slot.provider.name,
            limits: slot.limits,
            tokens: prepared.estimatedTokens,
            priority,
            workspaceId,
            ...(signal ? { signal } : {}),
          });
          try {
            return await call();
          } catch (error) {
            throwIfAborted(signal);
            throw error;
          }
        },
        retryPolicy,
        { ...retryDeps, sleep: abortableSleep(retryDeps.sleep, signal) },
      );
      breaker.onSuccess();
      return result;
    } catch (error) {
      if (error instanceof ProviderError && isRetryableKind(error.kind)) {
        breaker.onFailure();
      }
      throw error;
    }
  }

  async function readCache<T>(
    key: string,
    workspaceId: string | null,
    schema: z.ZodType<T>,
  ): Promise<{ found: true; data: T } | { found: false }> {
    try {
      const stored = await deps.cache.get(key, workspaceId);
      if (stored === null) {
        return { found: false };
      }
      const parsed = schema.safeParse(stored);
      return parsed.success ? { found: true, data: parsed.data } : { found: false };
    } catch (error) {
      report('Failed to read llm cache', error);
      return { found: false };
    }
  }

  async function writeCassette(key: string, entry: CassetteEntry): Promise<void> {
    try {
      await deps.cassettes.write(key, entry);
    } catch (error) {
      report('Failed to write llm cassette', error);
    }
  }

  async function persistResult(
    task: string,
    key: string,
    data: unknown,
    cassette: CassetteEntry,
    workspaceId: string | null,
  ): Promise<void> {
    if (config.mode === 'record') {
      await writeCassette(key, cassette);
      return;
    }
    try {
      const configured = config.cacheTtlSeconds[task] ?? null;
      const ttl = workspaceId !== null && configured === null ? WORKSPACE_CACHE_TTL_SECONDS : configured;
      await deps.cache.set(key, task, data, ttl, workspaceId);
    } catch (error) {
      report('Failed to write llm cache', error);
    }
  }

  async function replayGenerate<T>(
    request: GenerateRequest<T>,
    prepared: PreparedCall,
    base: CallBase,
    started: number,
  ): Promise<GenerateResult<T>> {
    const entry = await deps.cassettes.read(prepared.cacheKey);
    const parsed = parseStructured(entry.text, request.schema);
    if (!parsed.ok) {
      throw new LlmOutputInvalid(request.task, `Cassette output failed validation: ${parsed.reason}`);
    }
    const latencyMs = now() - started;
    await logCall(
      logFields(base, {
        provider: entry.provider,
        model: entry.model,
        status: 'ok',
        tokensIn: entry.tokensIn,
        tokensOut: entry.tokensOut,
        latencyMs,
      }),
    );
    return {
      data: parsed.data,
      provider: entry.provider,
      model: entry.model,
      tokensIn: entry.tokensIn,
      tokensOut: entry.tokensOut,
      latencyMs,
      cached: false,
    };
  }

  async function generate<T>(request: GenerateRequest<T>): Promise<GenerateResult<T>> {
    const started = now();
    const base: CallBase = {
      task: request.task,
      promptVersion: request.promptVersion,
      workspaceId: request.workspaceId,
      ...(request.signal ? { signal: request.signal } : {}),
    };
    assertWorkspaceId(request.workspaceId);
    if (request.cacheScope === 'workspace' && request.workspaceId === null) {
      throw new LlmInvalidRequest('cacheScope "workspace" requires a workspaceId');
    }
    const cacheWorkspaceId = request.cacheScope === 'workspace' ? request.workspaceId : null;
    const prepared = await prepare(
      request.task,
      request.promptVersion,
      request.input,
      request.maxOutputTokens,
      request.schema,
      cacheWorkspaceId,
    );

    if (config.mode === 'replay') {
      return replayGenerate(request, prepared, base, started);
    }

    if (config.mode === 'live' || config.mode === 'fake') {
      const hit = await readCache(prepared.cacheKey, cacheWorkspaceId, request.schema);
      if (hit.found) {
        const latencyMs = now() - started;
        await logCall(
          logFields(base, { provider: CACHE_PROVIDER, model: primaryModel, status: 'ok', cached: true, latencyMs }),
        );
        return {
          data: hit.data,
          provider: CACHE_PROVIDER,
          model: primaryModel,
          tokensIn: 0,
          tokensOut: 0,
          latencyMs,
          cached: true,
        };
      }
    }

    if (!config.enabled) {
      await logCall(
        logFields(base, { provider: CACHE_PROVIDER, model: primaryModel, status: 'error', errorCode: 'disabled' }),
      );
      throw new LlmDisabled();
    }

    const baseRequest = providerRequest(request.task, prepared, request.maxOutputTokens, request.priority, request.signal);
    const { result, slot } = await runWithFailover(
      request.priority,
      (candidate) =>
        generateStructured(request.task, request.schema, {
          call: (repairPrompt) =>
            guarded(
              candidate,
              prepared,
              request.priority,
              request.workspaceId,
              request.signal,
              (): Promise<ProviderResponse> =>
                candidate.provider.generate({
                  ...baseRequest,
                  user: repairPrompt ? `${prepared.user}\n\n${repairPrompt}` : prepared.user,
                }),
            ),
        }),
      base,
    );

    const latencyMs = now() - started;
    await logCall(
      logFields(base, {
        provider: slot.provider.name,
        model: slot.provider.model,
        status: slot === primary ? 'ok' : 'fallback',
        tokensIn: result.tokensIn,
        tokensOut: result.tokensOut,
        latencyMs,
      }),
    );
    await persistResult(request.task, prepared.cacheKey, result.data, {
      task: request.task,
      promptVersion: request.promptVersion,
      provider: slot.provider.name,
      model: slot.provider.model,
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      text: result.text,
    }, cacheWorkspaceId);
    return {
      data: result.data,
      provider: slot.provider.name,
      model: slot.provider.model,
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      latencyMs,
      cached: false,
    };
  }

  async function openStream(
    slot: ProviderSlot,
    prepared: PreparedCall,
    request: ProviderRequest,
    priority: Priority,
    workspaceId: string | null,
    signal: AbortSignal | undefined,
  ): Promise<OpenedStream> {
    return guarded(slot, prepared, priority, workspaceId, signal, async () => {
      const iterator = slot.provider.stream(request)[Symbol.asyncIterator]();
      try {
        return { iterator, first: await iterator.next() };
      } catch (error) {
        await iterator.return?.();
        throw error;
      }
    });
  }

  async function stream(request: StreamRequest): Promise<StreamResult> {
    const started = now();
    const base: CallBase = {
      task: request.task,
      promptVersion: request.promptVersion,
      workspaceId: request.workspaceId,
      ...(request.signal ? { signal: request.signal } : {}),
    };
    assertWorkspaceId(request.workspaceId);
    const prepared = await prepare(request.task, request.promptVersion, request.input, request.maxOutputTokens);

    if (config.mode === 'replay') {
      const entry = await deps.cassettes.read(prepared.cacheKey);
      return { provider: entry.provider, model: entry.model, chunks: splitChunks(entry.text) };
    }
    if (!config.enabled) {
      await logCall(
        logFields(base, { provider: CACHE_PROVIDER, model: primaryModel, status: 'error', errorCode: 'disabled' }),
      );
      throw new LlmDisabled();
    }

    const baseRequest = providerRequest(request.task, prepared, request.maxOutputTokens, request.priority, request.signal);
    const { result, slot } = await runWithFailover(
      request.priority,
      (candidate) =>
        openStream(candidate, prepared, baseRequest, request.priority, request.workspaceId, request.signal),
      base,
    );

    const chunks = (async function* (): AsyncGenerator<string> {
      let output = '';
      let completed = false;
      let errorCode: string | null = null;
      try {
        let step = result.first;
        while (!step.done) {
          output += step.value;
          yield step.value;
          step = await result.iterator.next();
        }
        completed = true;
      } catch (error) {
        const callerAborted = request.signal?.aborted === true;
        errorCode = callerAborted ? 'aborted' : error instanceof ProviderError ? error.kind : 'stream_error';
        if (!callerAborted && error instanceof ProviderError && isRetryableKind(error.kind)) {
          breakerFor(slot.provider).onFailure();
        }
        throw callerAborted ? new LlmAborted() : error;
      } finally {
        if (!completed) {
          await result.iterator.return?.().catch((error: unknown) => report('Failed to close llm stream', error));
        }
        const closedEarly = !completed && errorCode === null;
        const status: CallStatus = errorCode ? 'error' : slot === primary ? 'ok' : 'fallback';
        await logCall(
          logFields(base, {
            provider: slot.provider.name,
            model: slot.provider.model,
            status,
            tokensIn: Math.ceil((prepared.system.length + prepared.user.length) / CHARS_PER_TOKEN),
            tokensOut: Math.ceil(output.length / CHARS_PER_TOKEN),
            latencyMs: now() - started,
            errorCode: errorCode ?? (closedEarly ? 'closed_early' : null),
          }),
        );
        if (config.mode === 'record' && completed) {
          await writeCassette(prepared.cacheKey, {
            task: request.task,
            promptVersion: request.promptVersion,
            provider: slot.provider.name,
            model: slot.provider.model,
            tokensIn: 0,
            tokensOut: 0,
            text: output,
          });
        }
      }
    })();
    return { provider: slot.provider.name, model: slot.provider.model, chunks };
  }

  return { generate, stream };
}

async function* splitChunks(text: string): AsyncGenerator<string> {
  for (const part of text.split(/(?<=\s)/)) {
    yield part;
  }
}

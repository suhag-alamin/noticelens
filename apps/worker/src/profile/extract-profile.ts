import { QuotaDeferred, LlmDisabled, LlmOutputInvalid, LlmUnavailable } from '@noticelens/llm';
import {
  PROFILE_EXTRACT_PROMPT_VERSION,
  PROFILE_EXTRACT_TASK,
  QUEUE_CONFIG,
  profileExtractionSchema,
  type JobEventDto,
  type JobStatusDto,
  type ProfileExtractPayload,
  type ProfileExtraction,
} from '@noticelens/shared';
import { UnrecoverableError } from 'bullmq';
import type { ProfileDeps } from './deps';
import { ExtractionError, extractText } from './extract-text';

const MAX_OUTPUT_TOKENS = 2_048;

export interface JobFailure {
  code: string;
  message: string;
  retryable: boolean;
}

export function describeFailure(error: unknown): JobFailure {
  if (error instanceof ExtractionError) {
    return { code: error.code, message: error.message, retryable: false };
  }
  if (error instanceof LlmOutputInvalid) {
    return {
      code: 'EXTRACTION_FAILED',
      message: 'The assistant could not read this document. Fill in the profile manually.',
      retryable: false,
    };
  }
  if (error instanceof LlmUnavailable || error instanceof LlmDisabled) {
    return {
      code: 'LLM_UNAVAILABLE',
      message: 'The assistant is busy. Fill in the profile manually or try again shortly.',
      retryable: true,
    };
  }
  return { code: 'EXTRACTION_FAILED', message: 'Extraction failed.', retryable: true };
}

export function isFinalAttempt(failure: JobFailure, attemptsMade: number): boolean {
  return !failure.retryable || attemptsMade + 1 >= QUEUE_CONFIG.profile.attempts;
}

async function loadText(deps: ProfileDeps, payload: ProfileExtractPayload): Promise<string> {
  if (payload.text !== null) return payload.text;
  if (payload.fileId === null) throw new ExtractionError('FILE_NOT_FOUND', 'No source was provided.');
  const fileId = payload.fileId;
  const file = await deps.db.withWorkspace(
    { workspaceId: payload.workspaceId, userId: payload.userId },
    (tx) => tx.storedFile.findFirst({ where: { id: fileId }, select: { storageKey: true, mime: true } }),
  );
  if (!file) throw new ExtractionError('FILE_NOT_FOUND', 'The uploaded file was not found.');
  const bytes = await deps.storage.get(file.storageKey);
  return extractText(bytes, file.mime);
}

export async function extractProfile(
  deps: ProfileDeps,
  payload: ProfileExtractPayload,
): Promise<ProfileExtraction> {
  const text = await loadText(deps, payload);
  const result = await deps.llm.gateway.generate({
    task: PROFILE_EXTRACT_TASK,
    promptVersion: PROFILE_EXTRACT_PROMPT_VERSION,
    input: { documents: [{ id: 'capability', text }] },
    schema: profileExtractionSchema,
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    priority: 'interactive',
    workspaceId: payload.workspaceId,
    cacheScope: 'workspace',
  });
  return result.data;
}

export async function publishJobEvent(
  deps: ProfileDeps,
  workspaceId: string,
  job: JobStatusDto,
): Promise<void> {
  const event: JobEventDto = { type: 'job', workspaceId, job };
  try {
    await deps.events.publish(event);
  } catch (err) {
    deps.logger.warn({ err }, 'job event could not be published');
  }
}

export async function runExtractJob(
  deps: ProfileDeps,
  payload: ProfileExtractPayload,
  attemptsMade: number,
): Promise<ProfileExtraction> {
  try {
    const result = await extractProfile(deps, payload);
    await publishJobEvent(deps, payload.workspaceId, {
      jobId: payload.jobKey,
      status: 'completed',
      result,
      error: null,
    });
    return result;
  } catch (error) {
    if (error instanceof QuotaDeferred) throw error;
    const failure = describeFailure(error);
    if (isFinalAttempt(failure, attemptsMade)) {
      await publishJobEvent(deps, payload.workspaceId, {
        jobId: payload.jobKey,
        status: 'failed',
        result: null,
        error: { code: failure.code, message: failure.message },
      });
    }
    const reason = `${failure.code}: ${failure.message}`;
    throw failure.retryable ? new Error(reason) : new UnrecoverableError(reason);
  }
}

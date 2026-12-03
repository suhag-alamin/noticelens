import type { CallStatus } from './types';

export interface CallLogEntry {
  workspaceId: string | null;
  task: string;
  promptVersion: string;
  provider: string;
  model: string;
  tokensIn: number;
  tokensOut: number;
  latencyMs: number;
  cached: boolean;
  status: CallStatus;
  errorCode: string | null;
}

export interface CallLog {
  record(entry: CallLogEntry): Promise<void>;
}

export type ErrorReporter = (message: string, error: unknown) => void;

export async function recordSafely(log: CallLog, entry: CallLogEntry, report: ErrorReporter): Promise<void> {
  try {
    await log.record(entry);
  } catch (error) {
    report('Failed to record llm call', error);
  }
}

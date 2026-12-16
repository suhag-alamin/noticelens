import type { BidAssistChoice, DetailRequirementDto } from '@noticelens/shared';

const DAY_MS = 24 * 60 * 60 * 1000;
const PLAN_LIMIT_CODE = 'PLAN_LIMIT_REACHED';
const MIN_REASON_CHARS = 5;

export interface RequirementCounts {
  met: number;
  unclear: number;
  notMet: number;
}

export function countRequirements(requirements: readonly DetailRequirementDto[]): RequirementCounts {
  return {
    met: requirements.filter((entry) => entry.state === 'met').length,
    unclear: requirements.filter((entry) => entry.state === 'unclear').length,
    notMet: requirements.filter((entry) => entry.state === 'not-met').length,
  };
}

export function isPlanLimitError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code: unknown }).code === PLAN_LIMIT_CODE
  );
}

export function daysLeft(deadlineIso: string, now: number = Date.now()): number {
  return Math.ceil((new Date(deadlineIso).getTime() - now) / DAY_MS);
}

export function validateDecision(decision: BidAssistChoice | null, reason: string): string | null {
  if (decision === null) return 'Choose bid, maybe or no bid.';
  if (reason.trim().length < MIN_REASON_CHARS) {
    return 'Add a short reason so your team can follow the decision.';
  }
  return null;
}

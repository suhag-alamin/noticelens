import {
  locatePassage,
  type BidAssistPoint,
  type BidAssistPointDto,
  type BidAssistResultDto,
  type DetailPassageDto,
  type DetailRequirementDto,
  type MatchReason,
  type RequirementState,
  type StoredBidAssist,
  type StoredChecklist,
  type StoredJudge,
  type TenderRequirement,
} from '@noticelens/shared';

export interface ChunkRow {
  id: string;
  section: string;
  content: string;
}

const STATE_BY_STATUS: Record<StoredChecklist['items'][number]['status'], RequirementState> = {
  met: 'met',
  unclear: 'unclear',
  not_met: 'not-met',
};

export function toDetailPassages(chunks: readonly ChunkRow[]): DetailPassageDto[] {
  return chunks.map((chunk) => ({ id: chunk.id, section: chunk.section, text: chunk.content }));
}

export function toDetailRequirements(
  requirements: readonly TenderRequirement[],
  checklist: StoredChecklist | null,
  chunks: readonly ChunkRow[],
): DetailRequirementDto[] {
  const verdicts = new Map(checklist?.items.map((item) => [item.requirementId, item]) ?? []);
  return requirements.map((requirement) => {
    const verdict = verdicts.get(requirement.id);
    return {
      id: requirement.id,
      text: requirement.text,
      category: requirement.category,
      mandatory: requirement.mandatory,
      quote: requirement.quote,
      passageId: locatePassage(requirement.quote, chunks),
      state: verdict ? STATE_BY_STATUS[verdict.status] : null,
      note: verdict?.explanation ?? null,
    };
  });
}

export function toReasons(judge: StoredJudge | null, chunks: readonly ChunkRow[]): MatchReason[] {
  if (!judge) return [];
  return judge.reasons.map((reason) => ({
    text: reason.text,
    quote: reason.quote,
    passageId: locatePassage(reason.quote, chunks),
  }));
}

function toPoints(points: readonly BidAssistPoint[], chunks: readonly ChunkRow[]): BidAssistPointDto[] {
  return points.map((point) => ({
    text: point.text,
    quote: point.quote,
    passageId: point.quote === null ? null : locatePassage(point.quote, chunks),
  }));
}

export function toBidAssistResult(
  stored: StoredBidAssist,
  chunks: readonly ChunkRow[],
): BidAssistResultDto {
  return {
    choice: stored.choice,
    strengths: toPoints(stored.strengths, chunks),
    gaps: toPoints(stored.gaps, chunks),
    risks: toPoints(stored.risks, chunks),
    effort: stored.effort,
    rationale: stored.rationale,
  };
}

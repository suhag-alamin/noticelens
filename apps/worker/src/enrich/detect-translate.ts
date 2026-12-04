import {
  ENRICH_JOB_CHUNK_EMBED,
  chunkEmbedJobKey,
  tenderTranslateOutputSchema,
  type TenderTranslateOutput,
} from '@noticelens/shared';
import { enqueueOutbox } from '../ingest/outbox.js';
import { resolveStageFailures } from '../ingest/failures.js';
import type { EnrichDeps, StageResult } from './deps';
import { checkNumbers } from './numbers-check';
import { transitionState } from './pipeline-state';
import { loadVersion, type VersionRecord } from './version-record';

const TRANSLATE_TASK = 'tender.translate';
const TRANSLATE_PROMPT_VERSION = 'v1';
const MIN_OUTPUT_TOKENS = 2_048;
const MAX_OUTPUT_TOKENS = 16_384;
const OUTPUT_TOKENS_PER_CHAR = 0.35;
const OUTPUT_TOKEN_HEADROOM = 1_536;

export class TranslationNumbersMismatch extends Error {
  constructor(readonly missing: readonly string[]) {
    super(`translation changed numbers: ${missing.slice(0, 10).join(', ')}`);
    this.name = 'TranslationNumbersMismatch';
  }
}

export function needsTranslation(version: Pick<VersionRecord, 'originalLanguage'>): boolean {
  return version.originalLanguage !== null && version.originalLanguage !== 'en';
}

function sourceText(version: VersionRecord): string {
  return `TITLE: ${version.titleOriginal}\nDESCRIPTION:\n${version.descriptionOriginal ?? ''}`;
}

function outputBudget(text: string): number {
  const estimate = Math.ceil(text.length * OUTPUT_TOKENS_PER_CHAR) + OUTPUT_TOKEN_HEADROOM;
  return Math.min(MAX_OUTPUT_TOKENS, Math.max(MIN_OUTPUT_TOKENS, estimate));
}

async function translate(deps: EnrichDeps, version: VersionRecord): Promise<TenderTranslateOutput> {
  const text = sourceText(version);
  const result = await deps.llm.gateway.generate({
    task: TRANSLATE_TASK,
    promptVersion: TRANSLATE_PROMPT_VERSION,
    input: {
      variables: { sourceLanguage: version.originalLanguage ?? 'unknown' },
      documents: [{ id: 'notice', text }],
    },
    schema: tenderTranslateOutputSchema,
    maxOutputTokens: outputBudget(text),
    priority: 'background',
    workspaceId: null,
    cacheScope: 'global',
  });
  const translated = `${result.data.titleEn}\n${result.data.descriptionEn ?? ''}`;
  const check = checkNumbers(text, translated);
  if (!check.ok) throw new TranslationNumbersMismatch(check.missing);
  return result.data;
}

export async function detectTranslate(
  deps: EnrichDeps,
  tenderVersionId: string,
  version?: VersionRecord,
): Promise<StageResult> {
  const record = version ?? (await loadVersion(deps.db, tenderVersionId));
  if (record.pipelineState !== 'fetched') return 'skipped';

  const translation =
    needsTranslation(record) && record.titleEn === null ? await translate(deps, record) : null;

  await deps.db.transaction(async (tx) => {
    if (translation) {
      await tx.tenderVersion.update({
        where: { id: tenderVersionId },
        data: { titleEn: translation.titleEn, descriptionEn: translation.descriptionEn },
      });
    }
    await transitionState(tx, tenderVersionId, 'translated');
    await enqueueOutbox(tx, [
      {
        queue: 'embed',
        jobName: ENRICH_JOB_CHUNK_EMBED,
        payload: { jobKey: chunkEmbedJobKey(tenderVersionId), tenderVersionId },
      },
    ]);
    await resolveStageFailures(tx, record.publicationNumber, 'translate');
  });
  return 'done';
}

import { describe, expect, it } from 'vitest';
import { jobKeySchema } from '../queues';
import {
  chunkEmbedJobKey,
  detectTranslateJobKey,
  enrichPayloadSchema,
  summarizeJobKey,
  tenderRequirementsOutputSchema,
  tenderSummaryOutputSchema,
  tenderTranslateOutputSchema,
} from './enrich';

const VERSION_ID = '0c1f1b0e-6b0e-4f5e-9d58-3f0d6b5d4a11';

describe('enrich job keys', () => {
  it('builds valid deterministic keys per stage', () => {
    const keys = [
      detectTranslateJobKey(VERSION_ID),
      chunkEmbedJobKey(VERSION_ID),
      summarizeJobKey(VERSION_ID),
    ];
    for (const key of keys) expect(jobKeySchema.safeParse(key).success).toBe(true);
    expect(new Set(keys).size).toBe(3);
    expect(detectTranslateJobKey(VERSION_ID)).toBe(detectTranslateJobKey(VERSION_ID));
  });

  it('includes the prompt version in the summary key', () => {
    expect(summarizeJobKey(VERSION_ID)).toMatch(/\.v1$/);
  });
});

describe('enrichPayloadSchema', () => {
  it('requires a uuid tenderVersionId', () => {
    const jobKey = detectTranslateJobKey(VERSION_ID);
    expect(enrichPayloadSchema.safeParse({ jobKey, tenderVersionId: VERSION_ID }).success).toBe(true);
    expect(enrichPayloadSchema.safeParse({ jobKey, tenderVersionId: 'nope' }).success).toBe(false);
  });
});

describe('tender task output schemas', () => {
  it('accepts a translation and rejects empty titles', () => {
    expect(
      tenderTranslateOutputSchema.safeParse({ titleEn: 'Road works', descriptionEn: 'Repair' })
        .success,
    ).toBe(true);
    expect(
      tenderTranslateOutputSchema.safeParse({ titleEn: '', descriptionEn: null }).success,
    ).toBe(false);
  });

  it('accepts a summary without free text opinion fields', () => {
    const summary = {
      whatTheyWant: 'Resurfacing of a motorway',
      scope: ['12 km of asphalt'],
      duration: '18 months',
      keyDates: [{ label: 'Deadline', date: '2026-12-31' }],
      awardCriteria: [{ name: 'Price', weight: 60 }],
      eligibility: ['ISO 9001'],
    };
    expect(tenderSummaryOutputSchema.safeParse(summary).success).toBe(true);
    expect(tenderSummaryOutputSchema.safeParse({ ...summary, opinion: 'great' }).success).toBe(
      false,
    );
  });

  it('requires a quote on every requirement', () => {
    const item = { id: 'r1', text: 'ISO 9001', category: 'certification', mandatory: true };
    expect(tenderRequirementsOutputSchema.safeParse({ requirements: [item] }).success).toBe(false);
    expect(
      tenderRequirementsOutputSchema.safeParse({
        requirements: [{ ...item, quote: 'must hold ISO 9001' }],
      }).success,
    ).toBe(true);
  });
});

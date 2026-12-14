import { describe, expect, it } from 'vitest';
import {
  buildProfileCanonicalText,
  createProfileSchema,
  extractRequestSchema,
  jobKeySchema,
  matchProfileJobKey,
  profileEmbedJobKey,
  profileExtractJobKey,
  profileExtractionSchema,
  updateProfileSchema,
} from '../index';

const fields = {
  summary: 'We build accessible public sector web platforms across Europe.',
  services: ['Web development', 'UX research'],
  sectors: ['Public administration'],
  technologies: ['TypeScript'],
  certifications: ['ISO 27001'],
  pastClients: ['City of Lyon'],
};

const preferences = {
  countries: ['FR', 'DE'],
  languages: ['en', 'fr'],
  valueMinEur: 50_000,
  valueMaxEur: 500_000,
  cpvCodes: ['72212000'],
};

describe('FR-PRF-01 extraction output', () => {
  it('accepts a complete extraction', () => {
    const parsed = profileExtractionSchema.parse({
      summary: fields.summary,
      services: fields.services,
      sectors: fields.sectors,
      technologies: fields.technologies,
      certifications: fields.certifications,
      pastClients: fields.pastClients,
      typicalContractValue: { min: 10_000, max: 200_000, currency: 'EUR' },
      countries: ['FR'],
      languages: ['fr'],
      suggestedCpv: ['72212000'],
    });
    expect(parsed.services).toEqual(fields.services);
  });

  it('rejects unknown keys', () => {
    const result = profileExtractionSchema.safeParse({ services: [], extra: 1 });
    expect(result.success).toBe(false);
  });
});

describe('FR-PRF-01 extract request', () => {
  it('accepts a file id', () => {
    expect(extractRequestSchema.safeParse({ fileId: crypto.randomUUID() }).success).toBe(true);
  });

  it('accepts pasted text', () => {
    expect(extractRequestSchema.safeParse({ text: 'x'.repeat(200) }).success).toBe(true);
  });

  it('rejects both and neither', () => {
    expect(extractRequestSchema.safeParse({}).success).toBe(false);
    expect(
      extractRequestSchema.safeParse({ fileId: crypto.randomUUID(), text: 'x'.repeat(200) }).success,
    ).toBe(false);
  });

  it('rejects text over the limit', () => {
    expect(extractRequestSchema.safeParse({ text: 'x'.repeat(40_001) }).success).toBe(false);
  });
});

describe('FR-PRF-02 create and update', () => {
  it('validates a create payload', () => {
    const result = createProfileSchema.safeParse({ name: 'Acme', fields, preferences });
    expect(result.success).toBe(true);
  });

  it('rejects an inverted value range', () => {
    const result = createProfileSchema.safeParse({
      name: 'Acme',
      fields,
      preferences: { ...preferences, valueMinEur: 10, valueMaxEur: 5 },
    });
    expect(result.success).toBe(false);
  });

  it('requires the expected version on update', () => {
    expect(updateProfileSchema.safeParse({ name: 'Acme', fields, preferences }).success).toBe(
      false,
    );
    expect(
      updateProfileSchema.safeParse({ name: 'Acme', fields, preferences, expectedVersion: 1 })
        .success,
    ).toBe(true);
  });
});

describe('profile job keys', () => {
  it('builds deterministic keys that satisfy the job key rules', () => {
    const versionId = crypto.randomUUID();
    const workspaceId = crypto.randomUUID();
    const keys = [
      profileExtractJobKey(workspaceId, 'a'.repeat(64)),
      profileEmbedJobKey(versionId),
      matchProfileJobKey(versionId, 3),
    ];
    for (const key of keys) {
      expect(jobKeySchema.safeParse(key).success).toBe(true);
      expect(key.length).toBeLessThan(100);
    }
    expect(profileEmbedJobKey(versionId)).toBe(profileEmbedJobKey(versionId));
  });
});

describe('canonical profile text', () => {
  it('is stable and includes every populated field', () => {
    const text = buildProfileCanonicalText(fields, preferences);
    expect(text).toBe(buildProfileCanonicalText(fields, preferences));
    expect(text).toContain('Web development');
    expect(text).toContain('ISO 27001');
    expect(text).toContain('72212000');
  });

  it('stays under the embedder input limit', () => {
    const big = { ...fields, summary: 'a'.repeat(20_000) };
    expect(buildProfileCanonicalText(big, preferences).length).toBeLessThanOrEqual(7_900);
  });
});

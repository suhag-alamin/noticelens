import { describe, expect, it } from 'vitest';
import type { CompanyProfileDto, ProfileExtraction } from '@noticelens/shared';
import {
  buildProfileInput,
  extractionToExtras,
  extractionToForm,
  profileToExtras,
  profileToForm,
  upsertProfile,
} from './profile-view';

const extraction: ProfileExtraction = {
  summary: 'Northwind builds accessible public sector web platforms.',
  services: ['Web development'],
  sectors: ['Public administration'],
  technologies: ['TypeScript'],
  certifications: ['ISO 27001'],
  pastClients: ['City of Lyon'],
  typicalContractValue: { min: 50_000, max: 500_000, currency: 'EUR' },
  countries: ['DE', 'FR'],
  languages: ['en', 'de'],
  suggestedCpv: ['72212000'],
};

const profile: CompanyProfileDto = {
  id: 'p1',
  name: 'Northwind',
  version: 2,
  summary: 'Summary of the company and what it does.',
  services: ['Web development'],
  sectors: [],
  technologies: [],
  certifications: [],
  pastClients: ['City of Lyon'],
  valueMinEur: 10,
  valueMaxEur: 100,
  countries: ['DE'],
  languages: ['de'],
  cpvCodes: ['72212000'],
  isActive: true,
  updatedAt: '2026-12-01T00:00:00.000Z',
  versions: [],
};

describe('FR-PRF-01 extraction mapping', () => {
  it('maps an extraction onto the form', () => {
    const form = extractionToForm(extraction);
    expect(form).toMatchObject({
      summary: extraction.summary,
      services: ['Web development'],
      countries: ['DE', 'FR'],
      valueMinEur: 50_000,
      valueMaxEur: 500_000,
      cpvCodes: ['72212000'],
    });
  });

  it('uses zero bounds when no contract value was found', () => {
    const form = extractionToForm({ ...extraction, typicalContractValue: null });
    expect(form.valueMinEur).toBe(0);
    expect(form.valueMaxEur).toBe(0);
  });

  it('fills a missing bound from the other one', () => {
    const form = extractionToForm({
      ...extraction,
      typicalContractValue: { min: null, max: 90_000, currency: 'EUR' },
    });
    expect(form.valueMinEur).toBe(0);
    expect(form.valueMaxEur).toBe(90_000);
  });

  it('keeps fields the form does not show', () => {
    expect(extractionToExtras(extraction)).toEqual({
      pastClients: ['City of Lyon'],
      languages: ['en', 'de'],
    });
  });

  it('returns copies so edits never touch the extraction', () => {
    const form = extractionToForm(extraction);
    form.services.push('Other');
    expect(extraction.services).toEqual(['Web development']);
  });
});

describe('FR-PRF-02 profile mapping', () => {
  it('maps a profile onto the form and extras', () => {
    expect(profileToForm(profile).countries).toEqual(['DE']);
    expect(profileToExtras(profile)).toEqual({ pastClients: ['City of Lyon'], languages: ['de'] });
  });

  it('builds a create payload with fields and preferences split', () => {
    const input = buildProfileInput({
      name: 'Northwind',
      values: profileToForm(profile),
      extras: profileToExtras(profile),
      sourceFileId: 'f1',
    });
    expect(input).toEqual({
      name: 'Northwind',
      sourceFileId: 'f1',
      fields: {
        summary: profile.summary,
        services: ['Web development'],
        sectors: [],
        technologies: [],
        certifications: [],
        pastClients: ['City of Lyon'],
      },
      preferences: {
        countries: ['DE'],
        languages: ['de'],
        valueMinEur: 10,
        valueMaxEur: 100,
        cpvCodes: ['72212000'],
      },
    });
  });

  it('omits the source file when there is none', () => {
    const input = buildProfileInput({
      name: 'Northwind',
      values: profileToForm(profile),
      extras: profileToExtras(profile),
    });
    expect('sourceFileId' in input).toBe(false);
  });
});

describe('upsertProfile', () => {
  const other: CompanyProfileDto = { ...profile, id: 'p2', name: 'Other' };

  it('replaces a profile in place', () => {
    const updated = { ...profile, version: 3 };
    const result = upsertProfile([profile, other], updated);
    expect(result.map((item) => item.id)).toEqual(['p1', 'p2']);
    expect(result[0]?.version).toBe(3);
  });

  it('appends a new profile without mutating the input', () => {
    const list = [profile];
    const result = upsertProfile(list, other);
    expect(result).toHaveLength(2);
    expect(list).toHaveLength(1);
  });
});

import { describe, expect, it } from 'vitest';
import type { MatchInputRow } from '@noticelens/db';
import { buildProfileContext } from './profile-context';
import { scoreRows } from './score-rows';

const fields = {
  summary: 'We build accessible public sector websites.',
  services: ['Web development', 'Accessibility audits'],
  sectors: ['Public sector'],
  technologies: ['Next.js'],
  certifications: [],
  pastClients: [],
};
const preferences = {
  countries: ['DE', 'AT'],
  languages: ['de', 'en'],
  valueMinEur: 20_000,
  valueMaxEur: 300_000,
  cpvCodes: ['72212000'],
};

function profile() {
  const context = buildProfileContext({
    id: crypto.randomUUID(),
    workspaceId: crypto.randomUUID(),
    profileId: crypto.randomUUID(),
    fields,
    preferences,
    embedding: [0.1],
  });
  if (!context) throw new Error('invalid test profile');
  return context;
}

function row(patch: Partial<MatchInputRow> = {}): MatchInputRow {
  return {
    tenderVersionId: crypto.randomUUID(),
    rrf: null,
    cpvCodes: ['72212000'],
    country: 'DE',
    valueCents: 10_000_000,
    currency: 'EUR',
    similarity: 0.85,
    keywordRank: 0.2,
    ...patch,
  };
}

describe('buildProfileContext', () => {
  it('builds a tsquery from services, technologies and sectors', () => {
    const words = profile().tsQuery.split(' | ');
    expect(words).toEqual(expect.arrayContaining(["'web'", "'development'", "'accessibility'", "'next'", "'public'"]));
  });

  it('widens the value filter by the slack', () => {
    expect(profile().filter).toMatchObject({ minValueCents: 1_000_000, maxValueCents: 60_000_000 });
  });

  it('rejects a stored profile that no longer validates', () => {
    expect(
      buildProfileContext({
        id: crypto.randomUUID(),
        workspaceId: crypto.randomUUID(),
        profileId: crypto.randomUUID(),
        fields: {},
        preferences,
        embedding: [],
      }),
    ).toBeNull();
  });
});

describe('scoreRows', () => {
  it('scores a strong match high and keeps the tender id', () => {
    const strong = row();
    const [scored] = scoreRows([strong], profile());

    expect(scored?.tenderVersionId).toBe(strong.tenderVersionId);
    expect(scored?.featureScore).toBeGreaterThan(80);
    expect(scored?.features).toMatchObject({ cpv: 1, country: 1, value: 1 });
  });

  it('drops rows under the persist floor', () => {
    const weak = row({ similarity: 0.5, keywordRank: 0, cpvCodes: ['45000000'], country: 'FR', valueCents: null });

    expect(scoreRows([weak], profile())).toEqual([]);
  });

  it('is deterministic', () => {
    const rows = [row(), row({ similarity: 0.78 })];
    const context = profile();

    expect(scoreRows(rows, context)).toEqual(scoreRows(rows, context));
  });
});

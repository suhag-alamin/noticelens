import type { MatchInputRow, MatchUpsertRow } from '@noticelens/db';
import { MATCH_CONFIG, computeFeatures, featureScore } from '@noticelens/shared';
import type { ProfileContext } from './profile-context';

export function scoreRows(rows: readonly MatchInputRow[], profile: ProfileContext): MatchUpsertRow[] {
  const scored: MatchUpsertRow[] = [];
  for (const row of rows) {
    const features = computeFeatures({
      similarity: row.similarity,
      keywordRank: row.keywordRank,
      profileCpv: profile.preferences.cpvCodes,
      tenderCpv: row.cpvCodes,
      country: row.country,
      countries: profile.preferences.countries,
      valueCents: row.valueCents,
      currency: row.currency,
      valueMinEur: profile.preferences.valueMinEur,
      valueMaxEur: profile.preferences.valueMaxEur,
    });
    const score = featureScore(features);
    if (score < MATCH_CONFIG.minScore) continue;
    scored.push({
      workspaceId: profile.workspaceId,
      profileVersionId: profile.id,
      tenderVersionId: row.tenderVersionId,
      featureScore: score,
      features: { ...features },
    });
  }
  return scored;
}

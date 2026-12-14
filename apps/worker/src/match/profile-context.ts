import {
  buildKeywordTsQuery,
  type MatchableProfileVersion,
  type TenderFilter,
} from '@noticelens/db';
import {
  MATCH_CONFIG,
  buildProfileCanonicalText,
  profileFieldsSchema,
  profilePreferencesSchema,
  valueFilterBoundsCents,
  type ProfileFields,
  type ProfilePreferences,
} from '@noticelens/shared';

export interface ProfileContext {
  id: string;
  workspaceId: string;
  profileId: string;
  embedding: readonly number[];
  fields: ProfileFields;
  preferences: ProfilePreferences;
  tsQuery: string;
  filter: TenderFilter;
  canonicalText: string;
}

export function buildProfileContext(version: MatchableProfileVersion): ProfileContext | null {
  const fields = profileFieldsSchema.safeParse(version.fields);
  const preferences = profilePreferencesSchema.safeParse(version.preferences);
  if (!fields.success || !preferences.success) return null;
  const { minCents, maxCents } = valueFilterBoundsCents(
    preferences.data.valueMinEur,
    preferences.data.valueMaxEur,
  );
  return {
    id: version.id,
    workspaceId: version.workspaceId,
    profileId: version.profileId,
    embedding: version.embedding,
    fields: fields.data,
    preferences: preferences.data,
    tsQuery: buildKeywordTsQuery([
      ...fields.data.services,
      ...fields.data.technologies,
      ...fields.data.sectors,
    ]),
    filter: {
      countries: preferences.data.countries,
      minValueCents: minCents,
      maxValueCents: maxCents,
    },
    canonicalText: buildProfileCanonicalText(fields.data, preferences.data),
  };
}

export const CANDIDATE_LIMITS = {
  vectorLimit: MATCH_CONFIG.vectorLimit,
  keywordLimit: MATCH_CONFIG.keywordLimit,
  candidateCap: MATCH_CONFIG.candidateCap,
  rrfK: MATCH_CONFIG.rrfK,
} as const;

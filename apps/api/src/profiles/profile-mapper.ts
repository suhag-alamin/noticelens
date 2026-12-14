import {
  profileFieldsSchema,
  profilePreferencesSchema,
  type CompanyProfileDto,
  type ProfileFields,
  type ProfilePreferences,
} from '@noticelens/shared';
import { ApiError } from '../errors/api-error';

export interface VersionRow {
  version: number;
  fields: unknown;
  preferences: unknown;
  sourceFileId: string | null;
  createdAt: Date;
}

export interface ProfileRow {
  id: string;
  name: string;
  active: boolean;
  currentVersionId: string | null;
  createdAt: Date;
}

export function versionNote(version: number, sourceFileId: string | null): string {
  if (version > 1) return 'Edited';
  return sourceFileId ? 'Created from uploaded document' : 'Created';
}

function parseFields(value: unknown): ProfileFields {
  const parsed = profileFieldsSchema.safeParse(value);
  if (!parsed.success) throw new ApiError('INTERNAL', 'Stored profile fields are invalid.');
  return parsed.data;
}

function parsePreferences(value: unknown): ProfilePreferences {
  const parsed = profilePreferencesSchema.safeParse(value);
  if (!parsed.success) throw new ApiError('INTERNAL', 'Stored profile preferences are invalid.');
  return parsed.data;
}

export function toProfileDto(
  profile: ProfileRow,
  versions: readonly VersionRow[],
  currentVersion: number,
): CompanyProfileDto {
  const sorted = [...versions].sort((a, b) => b.version - a.version);
  const current = sorted.find((row) => row.version === currentVersion) ?? sorted[0];
  if (!current) throw new ApiError('INTERNAL', 'Profile has no versions.');
  const fields = parseFields(current.fields);
  const preferences = parsePreferences(current.preferences);
  return {
    id: profile.id,
    name: profile.name,
    version: current.version,
    summary: fields.summary,
    services: fields.services,
    sectors: fields.sectors,
    technologies: fields.technologies,
    certifications: fields.certifications,
    pastClients: fields.pastClients,
    valueMinEur: preferences.valueMinEur,
    valueMaxEur: preferences.valueMaxEur,
    countries: preferences.countries,
    languages: preferences.languages,
    cpvCodes: preferences.cpvCodes,
    isActive: profile.active,
    updatedAt: current.createdAt.toISOString(),
    versions: sorted.map((row) => ({
      version: row.version,
      updatedAt: row.createdAt.toISOString(),
      note: versionNote(row.version, row.sourceFileId),
    })),
  };
}

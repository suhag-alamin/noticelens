import type {
  CompanyProfileDto,
  CreateProfileInput,
  ProfileExtraction,
  ProfileFormInput,
} from '@noticelens/shared';

export interface ProfileExtras {
  pastClients: string[];
  languages: string[];
}

export const EMPTY_EXTRAS: ProfileExtras = { pastClients: [], languages: [] };

export const EMPTY_PROFILE_FORM: ProfileFormInput = {
  summary: '',
  services: [],
  sectors: [],
  technologies: [],
  certifications: [],
  countries: [],
  valueMinEur: 0,
  valueMaxEur: 0,
  cpvCodes: [],
};

export function extractionToForm(extraction: ProfileExtraction): ProfileFormInput {
  const value = extraction.typicalContractValue;
  return {
    summary: extraction.summary,
    services: [...extraction.services],
    sectors: [...extraction.sectors],
    technologies: [...extraction.technologies],
    certifications: [...extraction.certifications],
    countries: [...extraction.countries],
    valueMinEur: Math.round(value?.min ?? 0),
    valueMaxEur: Math.round(value?.max ?? 0),
    cpvCodes: [...extraction.suggestedCpv],
  };
}

export function extractionToExtras(extraction: ProfileExtraction): ProfileExtras {
  return { pastClients: [...extraction.pastClients], languages: [...extraction.languages] };
}

export function profileToForm(profile: CompanyProfileDto): ProfileFormInput {
  return {
    summary: profile.summary,
    services: [...profile.services],
    sectors: [...profile.sectors],
    technologies: [...profile.technologies],
    certifications: [...profile.certifications],
    countries: [...profile.countries],
    valueMinEur: profile.valueMinEur,
    valueMaxEur: profile.valueMaxEur,
    cpvCodes: [...profile.cpvCodes],
  };
}

export function profileToExtras(profile: CompanyProfileDto): ProfileExtras {
  return { pastClients: [...profile.pastClients], languages: [...profile.languages] };
}

export interface BuildProfileInput {
  name: string;
  values: ProfileFormInput;
  extras: ProfileExtras;
  sourceFileId?: string | undefined;
}

export function buildProfileInput({
  name,
  values,
  extras,
  sourceFileId,
}: BuildProfileInput): CreateProfileInput {
  return {
    name,
    ...(sourceFileId ? { sourceFileId } : {}),
    fields: {
      summary: values.summary,
      services: values.services,
      sectors: values.sectors,
      technologies: values.technologies,
      certifications: values.certifications,
      pastClients: extras.pastClients,
    },
    preferences: {
      countries: values.countries,
      languages: extras.languages,
      valueMinEur: values.valueMinEur,
      valueMaxEur: values.valueMaxEur,
      cpvCodes: values.cpvCodes,
    },
  };
}

export function upsertProfile(
  profiles: readonly CompanyProfileDto[],
  profile: CompanyProfileDto,
): CompanyProfileDto[] {
  const exists = profiles.some((item) => item.id === profile.id);
  return exists
    ? profiles.map((item) => (item.id === profile.id ? profile : item))
    : [...profiles, profile];
}

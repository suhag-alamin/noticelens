import { z } from 'zod';

export const TEAM_SIZES = ['1-4', '5-15', '16-50', '51-200'] as const;

export const workspaceStepSchema = z.object({
  name: z.string().trim().min(2, 'Name your workspace.').max(60, 'Keep it under 60 characters.'),
  country: z.string().length(2, 'Choose a country.'),
  teamSize: z.enum(TEAM_SIZES, { error: 'Choose a team size.' }),
});

const tagList = z.array(z.string().trim().min(1)).max(30, 'Keep it to 30 entries or fewer.');

export const profileStepSchema = z.object({
  summary: z.string().trim().min(20, 'Describe the company in at least 20 characters.'),
  services: tagList.min(1, 'Add at least one service.'),
  sectors: tagList,
  technologies: tagList,
  certifications: tagList,
});

export const preferencesStepSchema = z
  .object({
    countries: z.array(z.string().length(2)).min(1, 'Choose at least one country.'),
    valueMinEur: z.number({ error: 'Enter a number.' }).int().min(0, 'Cannot be negative.'),
    valueMaxEur: z.number({ error: 'Enter a number.' }).int().min(0, 'Cannot be negative.'),
    cpvCodes: z.array(z.string().regex(/^[0-9]{8}$/)).min(1, 'Choose at least one CPV code.'),
  })
  .refine((value) => value.valueMaxEur >= value.valueMinEur, {
    path: ['valueMaxEur'],
    message: 'The maximum must be at least the minimum.',
  });

export const profileFormSchema = z.intersection(profileStepSchema, preferencesStepSchema);

export const alertsStepSchema = z.object({
  isDigestOn: z.boolean(),
  digestTime: z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, 'Use the format HH:MM.'),
});

export type WorkspaceStepInput = z.infer<typeof workspaceStepSchema>;
export type ProfileStepInput = z.infer<typeof profileStepSchema>;
export type PreferencesStepInput = z.infer<typeof preferencesStepSchema>;
export type ProfileFormInput = z.infer<typeof profileFormSchema>;
export type AlertsStepInput = z.infer<typeof alertsStepSchema>;

'use client';

import * as React from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus } from 'lucide-react';
import { profileFormSchema, type CompanyProfileDto } from '@noticelens/shared';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { BlockSkeleton, PageHeader } from '@/components/app/page-header';
import { PlanLimitBanner } from '@/components/app/state/state-boundary';
import { useAppStore } from '@/components/app/app-store';
import { formatDate } from '@/lib/format';
import { PROFILES } from '@/lib/mock/profiles';
import { cn } from '@/lib/utils';
import { ProfileFields, type ProfileFormValues } from './profile-fields';

export function ProfilesSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <BlockSkeleton className="h-10 w-48" />
      <BlockSkeleton className="h-40" />
      <BlockSkeleton className="h-96" />
    </div>
  );
}

function toFormValues(profile: CompanyProfileDto): ProfileFormValues {
  return {
    summary: profile.summary,
    services: profile.services,
    sectors: profile.sectors,
    technologies: profile.technologies,
    certifications: profile.certifications,
    countries: profile.countries,
    valueMinEur: profile.valueMinEur,
    valueMaxEur: profile.valueMaxEur,
    cpvCodes: profile.cpvCodes,
  };
}

function ProfileEditor({ profile }: { profile: CompanyProfileDto }) {
  const { toast } = useToast();
  const [version, setVersion] = React.useState(profile.version);
  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: toFormValues(profile),
  });

  React.useEffect(() => {
    reset(toFormValues(profile));
    setVersion(profile.version);
  }, [profile, reset]);

  const onSubmit = async (values: ProfileFormValues) => {
    await new Promise((resolve) => window.setTimeout(resolve, 600));
    setVersion((current) => current + 1);
    reset(values);
    toast({
      title: 'New profile version saved',
      description: 'Matching re-runs for open tenders.',
      tone: 'success',
    });
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_20rem]">
      <form
        onSubmit={handleSubmit(onSubmit)}
        noValidate
        aria-labelledby="edit-heading"
        className="flex flex-col gap-6 rounded-lg border border-border bg-card p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="edit-heading" className="text-lg font-semibold">
            Edit {profile.name}
          </h2>
          <Badge variant="neutral">Version {version}</Badge>
        </div>
        <ProfileFields
          section="all"
          control={control}
          register={register}
          errors={errors}
          idPrefix={`edit-${profile.id}`}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={!isDirty || isSubmitting}>
            {isSubmitting ? 'Saving' : 'Save as new version'}
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={!isDirty}
            onClick={() => reset(toFormValues(profile))}
          >
            Discard changes
          </Button>
        </div>
      </form>
      <section
        aria-labelledby="history-heading"
        className="h-fit rounded-lg border border-border bg-card p-5"
      >
        <h2 id="history-heading" className="mb-3 text-lg font-semibold">
          Version history
        </h2>
        <ol className="flex flex-col gap-3">
          {profile.versions.map((entry) => (
            <li key={entry.version} className="text-sm">
              <span className="font-medium">Version {entry.version}</span>
              <span className="text-ink-muted"> · {formatDate(entry.updatedAt)}</span>
              <span className="block text-ink-muted">{entry.note}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

export function ProfilesView() {
  const { state, setProfile } = useAppStore();
  const [selectedId, setSelectedId] = React.useState(state.profileId);
  const selected = PROFILES.find((profile) => profile.id === selectedId) ?? PROFILES[0];
  const atLimit = PROFILES.length >= 3;

  return (
    <div>
      <PageHeader
        title="Company profiles"
        description="Each profile has its own matches. Editing creates a new version and re-runs matching."
        actions={
          atLimit ? null : (
            <Link href="/onboarding" className={buttonVariants()}>
              <Plus aria-hidden /> New profile
            </Link>
          )
        }
      />
      {atLimit ? (
        <PlanLimitBanner className="mb-4" message="Pro plans include 3 profiles." />
      ) : null}
      <ul className="mb-6 grid gap-3 md:grid-cols-2" aria-label="Profiles">
        {PROFILES.map((profile) => {
          const isSelected = profile.id === selectedId;
          return (
            <li
              key={profile.id}
              className={cn(
                'flex flex-col gap-2 rounded-lg border bg-card p-4',
                isSelected ? 'border-2 border-accent' : 'border-border',
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-base font-semibold">{profile.name}</h2>
                {profile.id === state.profileId ? <Badge variant="accent">Active</Badge> : null}
              </div>
              <p className="text-sm text-ink-muted">
                Version {profile.version}, updated {formatDate(profile.updatedAt)}
              </p>
              <p className="flex flex-wrap gap-1.5">
                {profile.services.slice(0, 4).map((service) => (
                  <Badge key={service} variant="neutral">
                    {service}
                  </Badge>
                ))}
              </p>
              <div className="mt-1 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant={isSelected ? 'primary' : 'secondary'}
                  aria-pressed={isSelected}
                  onClick={() => setSelectedId(profile.id)}
                >
                  {isSelected ? 'Editing' : 'Edit'}
                  <span className="sr-only"> {profile.name}</span>
                </Button>
                {profile.id === state.profileId ? null : (
                  <Button size="sm" variant="ghost" onClick={() => setProfile(profile.id)}>
                    Use for matches<span className="sr-only"> {profile.name}</span>
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {selected ? <ProfileEditor profile={selected} /> : null}
    </div>
  );
}

'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus } from 'lucide-react';
import { profileFormSchema, type CompanyProfileDto } from '@noticelens/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, fieldAria } from '@/components/ui/field';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { BlockSkeleton, PageHeader } from '@/components/app/page-header';
import { ErrorState, PlanLimitBanner } from '@/components/app/state/state-boundary';
import { useWorkspace } from '@/components/app/workspace-context';
import { ApiClientError } from '@/lib/api/client';
import { describeProfileError } from '@/lib/api/profile-errors';
import { profilesApi } from '@/lib/api/profiles';
import { formatDate } from '@/lib/format';
import {
  EMPTY_EXTRAS,
  EMPTY_PROFILE_FORM,
  buildProfileInput,
  profileToExtras,
  profileToForm,
} from '@/lib/profile-view';
import { cn } from '@/lib/utils';
import { ProfileFields, type ProfileFormValues } from './profile-fields';
import { useProfiles } from './use-profiles';

const MIN_NAME_LENGTH = 2;

export function ProfilesSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <BlockSkeleton className="h-10 w-48" />
      <BlockSkeleton className="h-40" />
      <BlockSkeleton className="h-96" />
    </div>
  );
}

interface ProfileEditorProps {
  workspaceId: string;
  profile: CompanyProfileDto | null;
  onSaved: (profile: CompanyProfileDto) => void;
  onLimit: () => void;
  onReload: () => void;
  onCancel?: () => void;
}

function ProfileEditor({
  workspaceId,
  profile,
  onSaved,
  onLimit,
  onReload,
  onCancel,
}: ProfileEditorProps) {
  const { toast } = useToast();
  const [name, setName] = React.useState(profile?.name ?? '');
  const [nameError, setNameError] = React.useState<string | undefined>();
  const initial = profile ? profileToForm(profile) : EMPTY_PROFILE_FORM;
  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: initial,
  });

  React.useEffect(() => {
    reset(profile ? profileToForm(profile) : EMPTY_PROFILE_FORM);
    setName(profile?.name ?? '');
    setNameError(undefined);
  }, [profile, reset]);

  const isNameChanged = name.trim() !== (profile?.name ?? '');
  const canSave = profile === null || isDirty || isNameChanged;

  const onSubmit = async (values: ProfileFormValues) => {
    const trimmed = name.trim();
    if (trimmed.length < MIN_NAME_LENGTH) {
      setNameError('Name the profile.');
      return;
    }
    setNameError(undefined);
    const input = buildProfileInput({
      name: trimmed,
      values,
      extras: profile ? profileToExtras(profile) : EMPTY_EXTRAS,
    });
    try {
      const saved = profile
        ? await profilesApi.update(workspaceId, profile.id, {
            ...input,
            expectedVersion: profile.version,
          })
        : await profilesApi.create(workspaceId, input);
      reset(profileToForm(saved));
      onSaved(saved);
      toast({
        title: profile ? 'New profile version saved' : 'Profile created',
        description: 'Matching re-runs for open tenders.',
        tone: 'success',
      });
    } catch (error) {
      if (error instanceof ApiClientError && error.code === 'PLAN_LIMIT_REACHED') onLimit();
      if (error instanceof ApiClientError && error.code === 'CONFLICT_STALE') onReload();
      toast({ title: 'Profile not saved', description: describeProfileError(error), tone: 'danger' });
    }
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
            {profile ? `Edit ${profile.name}` : 'New profile'}
          </h2>
          {profile ? <Badge variant="neutral">Version {profile.version}</Badge> : null}
        </div>
        <Field id="edit-name" label="Profile name" error={nameError}>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            {...fieldAria('edit-name', nameError)}
          />
        </Field>
        <ProfileFields
          section="all"
          control={control}
          register={register}
          errors={errors}
          idPrefix={`edit-${profile?.id ?? 'new'}`}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={!canSave || isSubmitting}>
            {isSubmitting ? 'Saving' : profile ? 'Save as new version' : 'Create profile'}
          </Button>
          {profile ? (
            <Button
              type="button"
              variant="ghost"
              disabled={!isDirty && !isNameChanged}
              onClick={() => {
                reset(profileToForm(profile));
                setName(profile.name);
              }}
            >
              Discard changes
            </Button>
          ) : (
            <Button type="button" variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
          )}
        </div>
      </form>
      {profile ? (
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
      ) : null}
    </div>
  );
}

export function ProfilesView() {
  const { current } = useWorkspace();
  const workspaceId = current.workspaceId;
  const { state, reload, save } = useProfiles(workspaceId);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [isCreating, setIsCreating] = React.useState(false);
  const [isLimitReached, setIsLimitReached] = React.useState(false);

  if (state.status === 'loading') return <ProfilesSkeleton />;
  if (state.status === 'error') return <ErrorState onRetry={reload} />;

  const profiles = state.profiles;
  if (profiles.length === 0 && !isCreating) {
    return (
      <EmptyState
        title="No company profile yet"
        description="A profile tells NoticeLens what you do, so it can match the right tenders."
        action={<Button onClick={() => setIsCreating(true)}>Create a profile</Button>}
      />
    );
  }
  const selected = isCreating
    ? null
    : (profiles.find((profile) => profile.id === selectedId) ?? profiles[0] ?? null);

  const handleSaved = (profile: CompanyProfileDto) => {
    save(profile);
    setSelectedId(profile.id);
    setIsCreating(false);
  };

  return (
    <div>
      <PageHeader
        title="Company profiles"
        description="Each profile has its own matches. Editing creates a new version and re-runs matching."
        actions={
          <Button onClick={() => setIsCreating(true)} disabled={isCreating}>
            <Plus aria-hidden /> New profile
          </Button>
        }
      />
      {isLimitReached ? (
        <PlanLimitBanner
          className="mb-4"
          message="Your plan includes a limited number of company profiles."
        />
      ) : null}
      <ul className="mb-6 grid gap-3 md:grid-cols-2" aria-label="Profiles">
        {profiles.map((profile) => {
          const isSelected = !isCreating && profile.id === selected?.id;
          return (
            <li
              key={profile.id}
              className={cn(
                'flex flex-col gap-2 rounded-lg border bg-card p-4',
                isSelected ? 'border-2 border-accent' : 'border-border',
              )}
            >
              <h2 className="text-base font-semibold">{profile.name}</h2>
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
                  onClick={() => {
                    setIsCreating(false);
                    setSelectedId(profile.id);
                  }}
                >
                  {isSelected ? 'Editing' : 'Edit'}
                  <span className="sr-only"> {profile.name}</span>
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      {selected || isCreating ? (
        <ProfileEditor
          key={selected?.id ?? 'new'}
          workspaceId={workspaceId}
          profile={selected}
          onSaved={handleSaved}
          onLimit={() => setIsLimitReached(true)}
          onReload={reload}
          onCancel={() => setIsCreating(false)}
        />
      ) : null}
    </div>
  );
}

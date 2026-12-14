'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  profileFormSchema,
  type AlertsStepInput,
  type WorkspaceStepInput,
} from '@noticelens/shared';
import { Stepper } from '@/components/ui/stepper';
import { PlanLimitBanner } from '@/components/app/state/state-boundary';
import type { ProfileFormValues } from '@/components/app/profile/profile-fields';
import { ApiClientError } from '@/lib/api/client';
import { describeProfileError } from '@/lib/api/profile-errors';
import { profilesApi } from '@/lib/api/profiles';
import { describeWorkspaceError } from '@/lib/api/workspace-errors';
import { workspacesApi } from '@/lib/api/workspaces';
import type { ScreenState } from '@/lib/force-state';
import {
  EMPTY_EXTRAS,
  EMPTY_PROFILE_FORM,
  buildProfileInput,
  extractionToExtras,
  extractionToForm,
} from '@/lib/profile-view';
import { selectWorkspace } from '@/lib/workspace/actions';
import { ProfileStep, type ExtractedProfile, type ProfileSource } from './profile-step';
import { AlertsStep, PreferencesStep, WorkspaceStep } from './steps';

const STEPS = [
  { label: 'Workspace', description: 'Name and team' },
  { label: 'Company profile', description: 'What you do' },
  { label: 'Preferences', description: 'Where and how big' },
  { label: 'Alerts', description: 'Daily digest' },
] as const;

const PROFILE_FIELDS = [
  'summary',
  'services',
  'sectors',
  'technologies',
  'certifications',
] as const;
const PREFERENCE_FIELDS = ['countries', 'valueMinEur', 'valueMaxEur', 'cpvCodes'] as const;

export function Wizard({ forced }: { forced: ScreenState | null }) {
  const router = useRouter();
  const [step, setStep] = React.useState(0);
  const [workspace, setWorkspace] = React.useState<WorkspaceStepInput>({
    name: '',
    country: '',
    teamSize: '5-15',
  });
  const [workspaceId, setWorkspaceId] = React.useState<string | null>(null);
  const [workspaceError, setWorkspaceError] = React.useState<string | undefined>();
  const [source, setSource] = React.useState<ProfileSource>('none');
  const [extras, setExtras] = React.useState(EMPTY_EXTRAS);
  const [sourceFileId, setSourceFileId] = React.useState<string | undefined>();
  const [alerts] = React.useState<AlertsStepInput>({ isDigestOn: true, digestTime: '08:00' });
  const [finishError, setFinishError] = React.useState<string | undefined>();
  const [isLimitReached, setIsLimitReached] = React.useState(false);
  const isProfileSaved = React.useRef(false);
  const headingRef = React.useRef<HTMLHeadingElement | null>(null);

  const {
    control,
    register,
    reset,
    trigger,
    getValues,
    formState: { errors },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: EMPTY_PROFILE_FORM,
  });

  React.useEffect(() => {
    headingRef.current?.focus();
  }, [step]);

  const saveWorkspace = async (values: WorkspaceStepInput) => {
    setWorkspaceError(undefined);
    try {
      if (workspaceId) {
        await workspacesApi.update(workspaceId, values);
      } else {
        const created = await workspacesApi.create(values);
        setWorkspaceId(created.id);
        await selectWorkspace(created.id).catch(() => undefined);
      }
      setWorkspace(values);
      setStep(1);
    } catch (cause) {
      setWorkspaceError(describeWorkspaceError(cause));
    }
  };

  const applyExtraction = React.useCallback(
    ({ extraction, sourceFileId: fileId }: ExtractedProfile) => {
      reset(extractionToForm(extraction));
      setExtras(extractionToExtras(extraction));
      setSourceFileId(fileId);
      setSource('ai');
    },
    [reset],
  );

  const next = async (fields: readonly (keyof ProfileFormValues)[]) => {
    const isValid = await trigger([...fields]);
    if (isValid) setStep((current) => current + 1);
  };

  const finish = async () => {
    if (!workspaceId) return;
    setFinishError(undefined);
    if (!isProfileSaved.current) {
      try {
        await profilesApi.create(
          workspaceId,
          buildProfileInput({ name: workspace.name, values: getValues(), extras, sourceFileId }),
        );
        isProfileSaved.current = true;
      } catch (cause) {
        setIsLimitReached(cause instanceof ApiClientError && cause.code === 'PLAN_LIMIT_REACHED');
        setFinishError(describeProfileError(cause));
        return;
      }
    }
    router.push('/app');
    router.refresh();
  };

  const showLimit = forced === 'limit' || isLimitReached;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      {showLimit ? (
        <PlanLimitBanner message="Your plan includes a limited number of company profiles. Upgrade to add more." />
      ) : null}
      <Stepper steps={STEPS} current={step} aria-label="Onboarding progress" />
      <section
        aria-labelledby="ob-title"
        className="rounded-lg border border-border bg-card p-5 sm:p-8"
      >
        <h1
          id="ob-title"
          ref={headingRef}
          tabIndex={-1}
          className="mb-6 text-xl font-semibold outline-none"
        >
          {STEPS[step]?.label ?? ''}
        </h1>
        {step === 0 ? (
          <WorkspaceStep initial={workspace} error={workspaceError} onNext={saveWorkspace} />
        ) : step === 1 && workspaceId ? (
          <ProfileStep
            workspaceId={workspaceId}
            control={control}
            register={register}
            errors={errors}
            source={source}
            onExtracted={applyExtraction}
            onSkip={() => setSource('manual')}
            forceFail={forced === 'error'}
            forceLoading={forced === 'loading'}
            onBack={() => setStep(0)}
            onNext={() => next(PROFILE_FIELDS)}
          />
        ) : step === 2 ? (
          <PreferencesStep
            control={control}
            register={register}
            errors={errors}
            onBack={() => setStep(1)}
            onNext={() => next(PREFERENCE_FIELDS)}
          />
        ) : (
          <AlertsStep
            initial={alerts}
            error={finishError}
            onBack={() => setStep(2)}
            onFinish={finish}
          />
        )}
      </section>
      <p className="text-center text-sm text-ink-muted">
        Not now?{' '}
        <Link href="/app" className="text-accent underline underline-offset-4">
          Skip to the app
        </Link>
      </p>
    </div>
  );
}

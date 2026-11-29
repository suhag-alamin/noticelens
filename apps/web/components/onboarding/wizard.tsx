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
} from '@tenderlens/shared';
import { Stepper } from '@/components/ui/stepper';
import { PlanLimitBanner } from '@/components/app/state/state-boundary';
import type { ProfileFormValues } from '@/components/app/profile/profile-fields';
import { EXTRACTED_PROFILE } from '@/lib/mock/profiles';
import type { ScreenState } from '@/lib/force-state';
import { AlertsStep, FirstMatches, PreferencesStep, ProfileStep, WorkspaceStep } from './steps';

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

const EMPTY_PROFILE: ProfileFormValues = {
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

export function Wizard({ forced }: { forced: ScreenState | null }) {
  const router = useRouter();
  const [step, setStep] = React.useState(0);
  const [isDone, setIsDone] = React.useState(false);
  const [workspace, setWorkspace] = React.useState<WorkspaceStepInput>({
    name: '',
    country: '',
    teamSize: '5-15',
  });
  const [alerts] = React.useState<AlertsStepInput>({ isDigestOn: true, digestTime: '08:00' });
  const headingRef = React.useRef<HTMLHeadingElement | null>(null);

  const {
    control,
    register,
    reset,
    trigger,
    formState: { errors },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: EMPTY_PROFILE,
  });

  React.useEffect(() => {
    headingRef.current?.focus();
  }, [step, isDone]);

  const fillExtracted = React.useCallback(() => {
    reset({
      summary: EXTRACTED_PROFILE.summary,
      services: [...EXTRACTED_PROFILE.services],
      sectors: [...EXTRACTED_PROFILE.sectors],
      technologies: [...EXTRACTED_PROFILE.technologies],
      certifications: [...EXTRACTED_PROFILE.certifications],
      countries: [...EXTRACTED_PROFILE.countries],
      valueMinEur: EXTRACTED_PROFILE.valueMinEur,
      valueMaxEur: EXTRACTED_PROFILE.valueMaxEur,
      cpvCodes: [...EXTRACTED_PROFILE.cpvCodes],
    });
  }, [reset]);

  const next = async (fields: readonly (keyof ProfileFormValues)[]) => {
    const isValid = await trigger([...fields]);
    if (isValid) setStep((current) => current + 1);
  };

  const title = isDone ? 'You are set up' : (STEPS[step]?.label ?? '');

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      {forced === 'limit' ? (
        <PlanLimitBanner message="The Free plan includes 1 company profile. Upgrade to add more." />
      ) : null}
      {isDone ? null : <Stepper steps={STEPS} current={step} aria-label="Onboarding progress" />}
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
          {title}
        </h1>
        {isDone ? (
          <FirstMatches onDone={() => router.push('/app')} />
        ) : step === 0 ? (
          <WorkspaceStep
            initial={workspace}
            onNext={(values) => {
              setWorkspace(values);
              setStep(1);
            }}
          />
        ) : step === 1 ? (
          <ProfileStep
            control={control}
            register={register}
            errors={errors}
            onExtracted={fillExtracted}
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
          <AlertsStep initial={alerts} onBack={() => setStep(2)} onFinish={() => setIsDone(true)} />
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

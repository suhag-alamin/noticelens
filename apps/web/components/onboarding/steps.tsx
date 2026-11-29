'use client';

import * as React from 'react';
import { useForm, type Control, type FieldErrors, type UseFormRegister } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2, Loader2 } from 'lucide-react';
import {
  alertsStepSchema,
  TEAM_SIZES,
  workspaceStepSchema,
  type AlertsStepInput,
  type WorkspaceStepInput,
} from '@tenderlens/shared';
import { Button } from '@/components/ui/button';
import { Field, fieldAria } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ProfileFields, type ProfileFormValues } from '@/components/app/profile/profile-fields';
import { TenderCard } from '@/components/app/tender-card';
import { ErrorState } from '@/components/app/state/state-boundary';
import { getFeed } from '@/lib/mock/matches';
import { COUNTRIES } from '@/lib/mock/tenders';
import { EXTRACTED_PROFILE } from '@/lib/mock/profiles';
import { UploadDropzone } from './upload-dropzone';

const EXTRACT_STEPS = [
  'Reading the document',
  'Finding services and sectors',
  'Suggesting CPV codes and countries',
] as const;
const EXTRACT_STEP_MS = 900;
const MATCH_TICK_MS = 250;
const TOP_MATCHES = 3;

interface WorkspaceStepProps {
  initial: WorkspaceStepInput;
  onNext: (values: WorkspaceStepInput) => void;
}

export function WorkspaceStep({ initial, onNext }: WorkspaceStepProps) {
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<WorkspaceStepInput>({
    resolver: zodResolver(workspaceStepSchema),
    defaultValues: initial,
  });
  const country = watch('country');
  const teamSize = watch('teamSize');
  return (
    <form onSubmit={handleSubmit(onNext)} noValidate className="flex flex-col gap-4">
      <Field
        id="ob-name"
        label="Workspace name"
        error={errors.name?.message}
        hint="Usually your company name."
      >
        <Input
          autoComplete="organization"
          {...fieldAria('ob-name', errors.name?.message, 'hint')}
          {...register('name')}
        />
      </Field>
      <Field id="ob-country" label="Country" error={errors.country?.message}>
        <Select
          value={country}
          onValueChange={(value) => setValue('country', value, { shouldValidate: true })}
        >
          <SelectTrigger id="ob-country" aria-invalid={errors.country ? true : undefined}>
            <SelectValue placeholder="Choose a country" />
          </SelectTrigger>
          <SelectContent>
            {COUNTRIES.map((entry) => (
              <SelectItem key={entry.code} value={entry.code}>
                {entry.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field id="ob-size" label="Team size" error={errors.teamSize?.message}>
        <Select
          value={teamSize}
          onValueChange={(value) =>
            setValue('teamSize', value as WorkspaceStepInput['teamSize'], { shouldValidate: true })
          }
        >
          <SelectTrigger id="ob-size" aria-invalid={errors.teamSize ? true : undefined}>
            <SelectValue placeholder="Choose a size" />
          </SelectTrigger>
          <SelectContent>
            {TEAM_SIZES.map((size) => (
              <SelectItem key={size} value={size}>
                {size} people
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Button type="submit" size="lg" className="self-end">
        Continue
      </Button>
    </form>
  );
}

type Phase = 'input' | 'extracting' | 'review';

interface ProfileStepProps {
  control: Control<ProfileFormValues>;
  register: UseFormRegister<ProfileFormValues>;
  errors: FieldErrors<ProfileFormValues>;
  onExtracted: () => void;
  forceFail: boolean;
  forceLoading: boolean;
  onBack: () => void;
  onNext: () => void;
}

export function ProfileStep({
  control,
  register,
  errors,
  onExtracted,
  forceFail,
  forceLoading,
  onBack,
  onNext,
}: ProfileStepProps) {
  const [phase, setPhase] = React.useState<Phase>(forceLoading ? 'extracting' : 'input');
  const [file, setFile] = React.useState<File | null>(null);
  const [pasted, setPasted] = React.useState('');
  const [stepIndex, setStepIndex] = React.useState(0);
  const [failed, setFailed] = React.useState(forceFail);
  const canExtract = file !== null || pasted.trim().length >= 40;

  React.useEffect(() => {
    if (phase !== 'extracting' || forceLoading) return;
    const timer = window.setTimeout(() => {
      if (stepIndex < EXTRACT_STEPS.length - 1) {
        setStepIndex((current) => current + 1);
        return;
      }
      onExtracted();
      setPhase('review');
    }, EXTRACT_STEP_MS);
    return () => window.clearTimeout(timer);
  }, [phase, stepIndex, onExtracted, forceLoading]);

  if (failed) {
    return (
      <div className="flex flex-col gap-4">
        <ErrorState
          onRetry={() => {
            setFailed(false);
            setPhase('input');
          }}
        />
      </div>
    );
  }

  if (phase === 'extracting') {
    const percent = Math.round(((stepIndex + 1) / EXTRACT_STEPS.length) * 100);
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        <h2 className="text-lg font-semibold">Extracting your profile</h2>
        <Progress value={percent} aria-label="Extraction progress" />
        <ol role="status" aria-live="polite" className="flex flex-col gap-2">
          {EXTRACT_STEPS.map((label, index) => (
            <li key={label} className="flex items-center gap-2 text-base">
              {index < stepIndex ? (
                <CheckCircle2 className="size-4 text-success" aria-hidden />
              ) : index === stepIndex ? (
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
              ) : (
                <span className="size-4" aria-hidden />
              )}
              <span className={index > stepIndex ? 'text-ink-muted' : ''}>{label}</span>
            </li>
          ))}
        </ol>
        <p className="text-sm text-ink-muted">
          AI reads your document and suggests fields. You review everything before it is saved.
        </p>
      </div>
    );
  }

  if (phase === 'input') {
    return (
      <div className="flex flex-col gap-4">
        <Tabs defaultValue="upload">
          <TabsList>
            <TabsTrigger value="upload">Upload a PDF or DOCX</TabsTrigger>
            <TabsTrigger value="paste">Paste a description</TabsTrigger>
          </TabsList>
          <TabsContent value="upload">
            <UploadDropzone file={file} onFile={setFile} />
          </TabsContent>
          <TabsContent value="paste" className="flex flex-col gap-2">
            <Label htmlFor="ob-paste">Describe your company</Label>
            <Textarea
              id="ob-paste"
              rows={7}
              value={pasted}
              onChange={(event) => setPasted(event.target.value)}
              placeholder="What you build, for whom, with which technologies, certifications, past clients and typical contract size."
            />
            <p className="text-sm text-ink-muted">
              {pasted.trim().length} characters. At least 40 needed.
            </p>
          </TabsContent>
        </Tabs>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button variant="ghost" onClick={onBack}>
            Back
          </Button>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="link"
              onClick={() => {
                onExtracted();
                setPhase('review');
              }}
            >
              Skip and fill in manually
            </Button>
            <Button size="lg" disabled={!canExtract} onClick={() => setPhase('extracting')}>
              Extract profile
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <p role="status" className="rounded-lg bg-accent-soft px-4 py-3 text-sm text-ink">
        <strong className="font-semibold">AI suggestion.</strong> We filled these fields from your
        document. Check each one and edit what is wrong.
      </p>
      <ProfileFields
        section="profile"
        control={control}
        register={register}
        errors={errors}
        idPrefix="ob"
      />
      <div className="flex justify-between gap-3">
        <Button variant="ghost" onClick={onBack}>
          Back
        </Button>
        <Button size="lg" onClick={onNext}>
          Continue
        </Button>
      </div>
    </div>
  );
}

interface PreferencesStepProps {
  control: Control<ProfileFormValues>;
  register: UseFormRegister<ProfileFormValues>;
  errors: FieldErrors<ProfileFormValues>;
  onBack: () => void;
  onNext: () => void;
}

export function PreferencesStep({
  control,
  register,
  errors,
  onBack,
  onNext,
}: PreferencesStepProps) {
  return (
    <div className="flex flex-col gap-5">
      <ProfileFields
        section="preferences"
        control={control}
        register={register}
        errors={errors}
        idPrefix="ob-pref"
      />
      <div className="flex justify-between gap-3">
        <Button variant="ghost" onClick={onBack}>
          Back
        </Button>
        <Button size="lg" onClick={onNext}>
          Continue
        </Button>
      </div>
    </div>
  );
}

interface AlertsStepProps {
  initial: AlertsStepInput;
  onBack: () => void;
  onFinish: (values: AlertsStepInput) => void;
}

export function AlertsStep({ initial, onBack, onFinish }: AlertsStepProps) {
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<AlertsStepInput>({
    resolver: zodResolver(alertsStepSchema),
    defaultValues: initial,
  });
  const isDigestOn = watch('isDigestOn');
  return (
    <form onSubmit={handleSubmit(onFinish)} noValidate className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-4">
        <div>
          <Label htmlFor="ob-digest" className="text-base">
            Daily email digest
          </Label>
          <p id="ob-digest-hint" className="text-sm text-ink-muted">
            New matches above score 70. No email on quiet days.
          </p>
        </div>
        <Switch
          id="ob-digest"
          aria-describedby="ob-digest-hint"
          checked={isDigestOn}
          onCheckedChange={(checked) => setValue('isDigestOn', checked)}
        />
      </div>
      <Field id="ob-time" label="Send at (your local time)" error={errors.digestTime?.message}>
        <Input
          type="time"
          disabled={!isDigestOn}
          className="w-40 font-mono"
          {...fieldAria('ob-time', errors.digestTime?.message)}
          {...register('digestTime')}
        />
      </Field>
      <div className="flex justify-between gap-3">
        <Button type="button" variant="ghost" onClick={onBack}>
          Back
        </Button>
        <Button type="submit" size="lg">
          Finish and see matches
        </Button>
      </div>
    </form>
  );
}

export function FirstMatches({ onDone }: { onDone: () => void }) {
  const [percent, setPercent] = React.useState(0);
  React.useEffect(() => {
    if (percent >= 100) return;
    const timer = window.setTimeout(
      () => setPercent((current) => Math.min(100, current + 20)),
      MATCH_TICK_MS,
    );
    return () => window.clearTimeout(timer);
  }, [percent]);
  const matches = getFeed('p1')
    .sort((a, b) => b.match.score - a.match.score)
    .slice(0, TOP_MATCHES);

  if (percent < 100) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <h2 className="text-lg font-semibold">Matching your profile</h2>
        <Progress value={percent} aria-label="Matching progress" />
        <p role="status" className="text-sm text-ink-muted">
          Scoring open tenders against {EXTRACTED_PROFILE.services.length} services and{' '}
          {EXTRACTED_PROFILE.cpvCodes.length} CPV codes.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">Your first matches</h2>
      <ul className="flex flex-col gap-3">
        {matches.map((item) => (
          <li key={item.tender.id}>
            <TenderCard item={item} isCompact />
          </li>
        ))}
      </ul>
      <Button size="lg" className="self-end" onClick={onDone}>
        Go to dashboard
      </Button>
    </div>
  );
}

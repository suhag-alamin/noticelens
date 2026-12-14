'use client';

import * as React from 'react';
import type { Control, FieldErrors, UseFormRegister } from 'react-hook-form';
import { CheckCircle2, Loader2, TriangleAlert } from 'lucide-react';
import type { ProfileExtraction } from '@noticelens/shared';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { ProfileFields, type ProfileFormValues } from '@/components/app/profile/profile-fields';
import { describeProfileError, describeJobError } from '@/lib/api/profile-errors';
import { filesApi, jobWaitDeps, profilesApi } from '@/lib/api/profiles';
import { JobWaitError, waitForJob } from '@/lib/job-wait';
import { UploadDropzone } from './upload-dropzone';

const MIN_PASTED_CHARS = 50;
const UPLOAD_PERCENT = 30;
const READ_PERCENT = 70;

type Phase = 'input' | 'extracting' | 'review';

export type ProfileSource = 'none' | 'ai' | 'manual';

export interface ExtractedProfile {
  extraction: ProfileExtraction;
  sourceFileId: string | undefined;
}

interface ProfileStepProps {
  workspaceId: string;
  control: Control<ProfileFormValues>;
  register: UseFormRegister<ProfileFormValues>;
  errors: FieldErrors<ProfileFormValues>;
  source: ProfileSource;
  onExtracted: (result: ExtractedProfile) => void;
  onSkip: () => void;
  forceFail: boolean;
  forceLoading: boolean;
  onBack: () => void;
  onNext: () => void;
}

export function ProfileStep({
  workspaceId,
  control,
  register,
  errors,
  source,
  onExtracted,
  onSkip,
  forceFail,
  forceLoading,
  onBack,
  onNext,
}: ProfileStepProps) {
  const [phase, setPhase] = React.useState<Phase>(
    forceLoading ? 'extracting' : source === 'none' ? 'input' : 'review',
  );
  const [file, setFile] = React.useState<File | null>(null);
  const [pasted, setPasted] = React.useState('');
  const [isUploading, setIsUploading] = React.useState(false);
  const [failure, setFailure] = React.useState<string | null>(
    forceFail ? 'Something went wrong on our side. Try again.' : null,
  );
  const abortRef = React.useRef<AbortController | null>(null);
  const canExtract = file !== null || pasted.trim().length >= MIN_PASTED_CHARS;

  React.useEffect(() => () => abortRef.current?.abort(), []);

  const extract = async () => {
    const controller = new AbortController();
    abortRef.current = controller;
    setFailure(null);
    setPhase('extracting');
    try {
      let sourceFileId: string | undefined;
      if (file) {
        setIsUploading(true);
        sourceFileId = (await filesApi.upload(workspaceId, file)).id;
        setIsUploading(false);
      }
      const request = sourceFileId ? { fileId: sourceFileId } : { text: pasted.trim() };
      const { jobId } = await profilesApi.extract(workspaceId, request);
      const job = await waitForJob(jobWaitDeps(workspaceId), jobId, controller.signal);
      if (job.status !== 'completed' || !job.result) {
        setFailure(describeJobError(job.error ?? { code: 'EXTRACTION_FAILED', message: '' }));
        setPhase('input');
        return;
      }
      onExtracted({ extraction: job.result, sourceFileId });
      setPhase('review');
    } catch (error) {
      if (error instanceof JobWaitError && error.code === 'ABORTED') return;
      setIsUploading(false);
      setFailure(
        error instanceof JobWaitError
          ? 'This is taking longer than usual. Try again or fill in the profile manually.'
          : describeProfileError(error),
      );
      setPhase('input');
    }
  };

  if (phase === 'extracting') {
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        <h2 className="text-lg font-semibold">Extracting your profile</h2>
        <Progress
          value={isUploading ? UPLOAD_PERCENT : READ_PERCENT}
          aria-label="Extraction progress"
        />
        <ol role="status" aria-live="polite" className="flex flex-col gap-2">
          {file ? (
            <li className="flex items-center gap-2 text-base">
              {isUploading ? (
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
              ) : (
                <CheckCircle2 className="size-4 text-success" aria-hidden />
              )}
              <span>Uploading the document</span>
            </li>
          ) : null}
          <li className={`flex items-center gap-2 text-base ${isUploading ? 'text-ink-muted' : ''}`}>
            {isUploading ? (
              <span className="size-4" aria-hidden />
            ) : (
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
            )}
            <span>Reading it and finding services, sectors and CPV codes</span>
          </li>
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
        {failure ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-danger/40 bg-surface-raised px-4 py-3 text-sm"
          >
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
            <span>{failure}</span>
          </p>
        ) : null}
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
              {pasted.trim().length} characters. At least {MIN_PASTED_CHARS} needed.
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
                onSkip();
                setPhase('review');
              }}
            >
              Skip and fill in manually
            </Button>
            <Button size="lg" disabled={!canExtract} onClick={() => void extract()}>
              Extract profile
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {source === 'ai' ? (
        <p role="status" className="rounded-lg bg-accent-soft px-4 py-3 text-sm text-ink">
          <strong className="font-semibold">AI suggestion.</strong> We filled these fields from your
          document. Check each one and edit what is wrong.
        </p>
      ) : null}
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

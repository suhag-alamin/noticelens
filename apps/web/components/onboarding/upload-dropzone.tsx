'use client';

import * as React from 'react';
import { FileText, UploadCloud, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const MAX_BYTES = 10 * 1024 * 1024;
const ACCEPTED = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];

interface UploadDropzoneProps {
  file: File | null;
  onFile: (file: File | null) => void;
}

export function UploadDropzone({ file, onFile }: UploadDropzoneProps) {
  const [isOver, setIsOver] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  const accept = (candidate: File | undefined) => {
    if (!candidate) return;
    if (!ACCEPTED.includes(candidate.type) && !/\.(pdf|docx)$/i.test(candidate.name)) {
      setError('Upload a PDF or DOCX file.');
      return;
    }
    if (candidate.size > MAX_BYTES) {
      setError('The file is larger than 10 MB. Upload a smaller file or paste the text.');
      return;
    }
    setError(null);
    onFile(candidate);
  };

  if (file) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-border bg-surface-raised p-4">
        <FileText className="size-6 text-accent" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-medium">{file.name}</p>
          <p className="text-sm text-ink-muted">{(file.size / 1024).toFixed(0)} KB</p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Remove ${file.name}`}
          onClick={() => onFile(null)}
        >
          <X aria-hidden />
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setIsOver(true);
        }}
        onDragLeave={() => setIsOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setIsOver(false);
          accept(event.dataTransfer.files[0]);
        }}
        className={cn(
          'flex flex-col items-center gap-2 rounded-lg border-2 border-dashed px-6 py-10 text-center',
          isOver ? 'border-accent bg-accent-soft' : 'border-border-strong bg-surface-raised',
        )}
      >
        <UploadCloud className="size-8 text-ink-muted" aria-hidden />
        <p className="text-base font-medium">Drop your capability statement here</p>
        <p className="text-sm text-ink-muted">PDF or DOCX, up to 10 MB</p>
        <Button type="button" variant="secondary" onClick={() => inputRef.current?.click()}>
          Choose a file
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.docx"
          className="sr-only"
          tabIndex={-1}
          aria-label="Upload capability statement"
          onChange={(event) => accept(event.target.files?.[0])}
        />
      </div>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

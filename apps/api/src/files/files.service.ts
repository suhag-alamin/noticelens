import { createHash, randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import {
  AUDIT_ACTIONS,
  UPLOAD_MAX_BYTES,
  type FileDto,
  type SignedUrlDto,
} from '@noticelens/shared';
import type { AuditService } from '../auth/audit.service';
import { requireWorkspaceContext } from '../common/workspace-context';
import { uuidv7 } from '../common/uuid';
import type { Env } from '../config/env';
import { ApiError } from '../errors/api-error';
import type { ObjectStorage } from '../storage/object-storage';
import { SIGNED_URL_TTL_SECONDS } from '../storage/object-storage';
import { AUDIT_SERVICE, ENV, IP_RATE_LIMITER, OBJECT_STORAGE } from '../tokens';
import { TenantPrismaService } from '../workspaces/tenant-prisma.service';
import type { IpRateLimiter } from '../auth/ip-rate-limiter';
import { sniffUpload } from './file-sniffer';

const SECONDS_PER_HOUR = 3_600;
const MAX_NAME_LENGTH = 200;
const FIRST_PRINTABLE = 0x20;
const DELETE_CHAR = 0x7f;
const PATH_SEPARATORS = /[\\/]/g;

export interface IncomingUpload {
  filename: string;
  bytes: Buffer;
}

export function sanitizeFileName(name: string): string {
  const printable = [...name]
    .filter((char) => {
      const code = char.charCodeAt(0);
      return code >= FIRST_PRINTABLE && code !== DELETE_CHAR;
    })
    .join('');
  const cleaned = printable.replace(PATH_SEPARATORS, '_').trim();
  return (cleaned || 'upload').slice(0, MAX_NAME_LENGTH);
}

function toDto(row: {
  id: string;
  originalName: string;
  mime: string;
  sizeBytes: number;
  sha256: string;
  createdAt: Date;
}): FileDto {
  return {
    id: row.id,
    originalName: row.originalName,
    mime: row.mime,
    sizeBytes: row.sizeBytes,
    sha256: row.sha256,
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class FilesService {
  constructor(
    @Inject(TenantPrismaService) private readonly tenantPrisma: TenantPrismaService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
    @Inject(AUDIT_SERVICE) private readonly audit: AuditService,
    @Inject(IP_RATE_LIMITER) private readonly limiter: IpRateLimiter,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async upload(upload: IncomingUpload): Promise<FileDto> {
    const scope = requireWorkspaceContext();
    await this.consumeUploadQuota(scope.userId);

    if (upload.bytes.length === 0) throw new ApiError('UPLOAD_INVALID', 'The file is empty.');
    if (upload.bytes.length > UPLOAD_MAX_BYTES) {
      throw new ApiError('UPLOAD_INVALID', 'Files can be at most 10 MB.');
    }
    const sniffed = sniffUpload(upload.bytes);
    if (!sniffed) {
      throw new ApiError('UPLOAD_INVALID', 'Upload a PDF or DOCX file.');
    }

    const storageKey = `${scope.workspaceId}/${randomUUID()}`;
    const sha256 = createHash('sha256').update(upload.bytes).digest('hex');
    await this.storage.put(storageKey, upload.bytes, sniffed.mime);

    return this.tenantPrisma.run(async (tx) => {
      const row = await tx.storedFile.create({
        data: {
          id: uuidv7(),
          workspaceId: scope.workspaceId,
          uploadedBy: scope.userId,
          storageKey,
          originalName: sanitizeFileName(upload.filename),
          mime: sniffed.mime,
          sizeBytes: upload.bytes.length,
          sha256,
        },
      });
      await this.audit.recordIn(tx, scope, AUDIT_ACTIONS.fileUploaded, {
        type: 'file',
        id: row.id,
      }, { sizeBytes: row.sizeBytes, mime: row.mime });
      return toDto(row);
    });
  }

  async signedUrl(fileId: string): Promise<SignedUrlDto> {
    const storageKey = await this.tenantPrisma.run(async (tx) => {
      const row = await tx.storedFile.findFirst({
        where: { id: fileId },
        select: { storageKey: true },
      });
      return row?.storageKey ?? null;
    });
    if (!storageKey) throw new ApiError('NOT_FOUND', 'File not found.');
    return {
      url: await this.storage.signedGetUrl(storageKey, SIGNED_URL_TTL_SECONDS),
      expiresInSeconds: SIGNED_URL_TTL_SECONDS,
    };
  }

  private async consumeUploadQuota(userId: string): Promise<void> {
    const result = await this.limiter.consume(
      `upload-${userId}`,
      'upload',
      this.env.UPLOADS_PER_HOUR,
      SECONDS_PER_HOUR,
    );
    if (!result.allowed) {
      throw new ApiError('RATE_LIMITED', 'Too many uploads. Try again later.', {
        retryAfterSeconds: result.retryAfterSeconds,
      });
    }
  }
}

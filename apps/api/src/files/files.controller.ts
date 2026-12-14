import '@fastify/multipart';
import { z } from 'zod';
import { Controller, Get, Inject, Param, Post, Req } from '@nestjs/common';
import type { FileDto, SignedUrlDto } from '@noticelens/shared';
import type { FastifyRequest } from 'fastify';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { ApiError } from '../errors/api-error';
import { Roles } from '../workspaces/roles';
import { WorkspaceScope } from '../workspaces/workspace-scope';
import { FilesService } from './files.service';

async function readUpload(request: FastifyRequest): Promise<{ filename: string; bytes: Buffer }> {
  if (!request.isMultipart()) {
    throw new ApiError('UPLOAD_INVALID', 'Send the file as multipart form data.');
  }
  const part = await request.file();
  if (!part) throw new ApiError('UPLOAD_INVALID', 'No file was attached.');
  try {
    return { filename: part.filename, bytes: await part.toBuffer() };
  } catch (error) {
    if ((error as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE') {
      throw new ApiError('UPLOAD_INVALID', 'Files can be at most 10 MB.');
    }
    throw error;
  }
}

@Controller()
export class FilesController {
  constructor(@Inject(FilesService) private readonly files: FilesService) {}

  @Post('w/:workspaceId/files')
  @WorkspaceScope()
  @Roles('member')
  async upload(@Req() request: FastifyRequest): Promise<FileDto> {
    return this.files.upload(await readUpload(request));
  }

  @Get('w/:workspaceId/files/:fileId/url')
  @WorkspaceScope()
  @Roles('member')
  url(@Param('fileId', new ZodValidationPipe(z.uuid())) fileId: string): Promise<SignedUrlDto> {
    return this.files.signedUrl(fileId);
  }
}

import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import {
  createProfileSchema,
  extractRequestSchema,
  jobKeySchema,
  updateProfileSchema,
  type CompanyProfileDto,
  type CreateProfileInput,
  type ExtractRequest,
  type JobStatusDto,
  type Page,
  type UpdateProfileInput,
} from '@noticelens/shared';
import { z } from 'zod';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Roles } from '../workspaces/roles';
import { WorkspaceScope } from '../workspaces/workspace-scope';
import { ProfilesService } from './profiles.service';

const idPipe = new ZodValidationPipe(z.uuid());
const jobIdPipe = new ZodValidationPipe(jobKeySchema);

@Controller()
export class ProfilesController {
  constructor(@Inject(ProfilesService) private readonly profiles: ProfilesService) {}

  @Post('w/:workspaceId/profiles/extract')
  @WorkspaceScope()
  @Roles('member')
  @HttpCode(202)
  extract(
    @Body(new ZodValidationPipe(extractRequestSchema)) body: ExtractRequest,
  ): Promise<{ jobId: string }> {
    return this.profiles.extract(body);
  }

  @Get('w/:workspaceId/jobs/:jobId')
  @WorkspaceScope()
  @Roles('member')
  jobStatus(@Param('jobId', jobIdPipe) jobId: string): Promise<JobStatusDto> {
    return this.profiles.jobStatus(jobId);
  }

  @Get('w/:workspaceId/profiles')
  @WorkspaceScope()
  list(): Promise<Page<CompanyProfileDto>> {
    return this.profiles.list();
  }

  @Get('w/:workspaceId/profiles/:profileId')
  @WorkspaceScope()
  get(@Param('profileId', idPipe) profileId: string): Promise<CompanyProfileDto> {
    return this.profiles.get(profileId);
  }

  @Post('w/:workspaceId/profiles')
  @WorkspaceScope()
  @Roles('member')
  create(
    @Body(new ZodValidationPipe(createProfileSchema)) body: CreateProfileInput,
  ): Promise<CompanyProfileDto> {
    return this.profiles.create(body);
  }

  @Put('w/:workspaceId/profiles/:profileId')
  @WorkspaceScope()
  @Roles('member')
  update(
    @Param('profileId', idPipe) profileId: string,
    @Body(new ZodValidationPipe(updateProfileSchema)) body: UpdateProfileInput,
  ): Promise<CompanyProfileDto> {
    return this.profiles.update(profileId, body);
  }

  @Delete('w/:workspaceId/profiles/:profileId')
  @WorkspaceScope()
  @Roles('member')
  @HttpCode(204)
  remove(@Param('profileId', idPipe) profileId: string): Promise<void> {
    return this.profiles.remove(profileId);
  }
}

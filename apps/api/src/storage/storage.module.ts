import { Global, Module } from '@nestjs/common';
import type { Env } from '../config/env';
import { OBJECT_STORAGE, ENV } from '../tokens';
import { S3Storage } from './s3-storage';
import { UnconfiguredStorage } from './unconfigured-storage';

@Global()
@Module({
  providers: [
    {
      provide: OBJECT_STORAGE,
      inject: [ENV],
      useFactory: (env: Env) =>
        env.S3_ENDPOINT && env.S3_BUCKET && env.S3_ACCESS_KEY && env.S3_SECRET_KEY
          ? new S3Storage({
              endpoint: env.S3_ENDPOINT,
              bucket: env.S3_BUCKET,
              accessKeyId: env.S3_ACCESS_KEY,
              secretAccessKey: env.S3_SECRET_KEY,
              region: env.S3_REGION,
            })
          : new UnconfiguredStorage(),
    },
  ],
  exports: [OBJECT_STORAGE],
})
export class StorageModule {}

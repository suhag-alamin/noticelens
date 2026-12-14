import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import type { ObjectReader } from './deps';

export interface S3ReaderOptions {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
}

export class S3Reader implements ObjectReader {
  private readonly client: S3Client;

  constructor(private readonly options: S3ReaderOptions) {
    this.client = new S3Client({
      endpoint: options.endpoint,
      region: options.region,
      forcePathStyle: true,
      credentials: { accessKeyId: options.accessKeyId, secretAccessKey: options.secretAccessKey },
    });
  }

  async get(key: string): Promise<Buffer> {
    const response = await this.client.send(
      new GetObjectCommand({ Bucket: this.options.bucket, Key: key }),
    );
    if (!response.Body) throw new Error('object has no body');
    return Buffer.from(await response.Body.transformToByteArray());
  }

  destroy(): void {
    this.client.destroy();
  }
}

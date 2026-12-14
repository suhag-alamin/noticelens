export const SIGNED_URL_TTL_SECONDS = 300;

export interface ObjectStorage {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  signedGetUrl(key: string, ttlSeconds?: number): Promise<string>;
}

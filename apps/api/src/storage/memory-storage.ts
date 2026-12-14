import { SIGNED_URL_TTL_SECONDS, type ObjectStorage } from './object-storage';

export class MemoryStorage implements ObjectStorage {
  private readonly objects = new Map<string, Buffer>();

  async put(key: string, body: Buffer): Promise<void> {
    this.objects.set(key, Buffer.from(body));
  }

  async get(key: string): Promise<Buffer> {
    const body = this.objects.get(key);
    if (!body) throw new Error(`Object not found: ${key}`);
    return Buffer.from(body);
  }

  async signedGetUrl(key: string, ttlSeconds = SIGNED_URL_TTL_SECONDS): Promise<string> {
    return `memory://${key}?expires=${ttlSeconds}`;
  }

  has(key: string): boolean {
    return this.objects.has(key);
  }
}

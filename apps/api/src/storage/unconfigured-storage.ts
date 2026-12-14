import { ApiError } from '../errors/api-error';
import type { ObjectStorage } from './object-storage';

export class UnconfiguredStorage implements ObjectStorage {
  put(): Promise<void> {
    return this.fail();
  }

  get(): Promise<Buffer> {
    return this.fail();
  }

  signedGetUrl(): Promise<string> {
    return this.fail();
  }

  private fail(): never {
    throw new ApiError('INTERNAL', 'Object storage is not configured.');
  }
}

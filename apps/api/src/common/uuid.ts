import { randomBytes } from 'node:crypto';

const TIMESTAMP_BYTES = 6;
const UUID_BYTES = 16;
const VERSION_7 = 0x70;
const VARIANT_RFC = 0x80;

export function uuidv7(now: number = Date.now()): string {
  const bytes = randomBytes(UUID_BYTES);
  for (let i = 0; i < TIMESTAMP_BYTES; i += 1) {
    bytes[i] = Math.floor(now / 2 ** (8 * (TIMESTAMP_BYTES - 1 - i))) & 0xff;
  }
  bytes[6] = (bytes[6]! & 0x0f) | VERSION_7;
  bytes[8] = (bytes[8]! & 0x3f) | VARIANT_RFC;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

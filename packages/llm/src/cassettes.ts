import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { CassetteMiss } from './errors';

export const cassetteEntrySchema = z.object({
  task: z.string(),
  promptVersion: z.string(),
  provider: z.string(),
  model: z.string(),
  tokensIn: z.number().int().nonnegative(),
  tokensOut: z.number().int().nonnegative(),
  text: z.string(),
});

export type CassetteEntry = z.infer<typeof cassetteEntrySchema>;

const CASSETTE_KEY = /^[a-f0-9]{64}$/;

export interface CassetteStore {
  read(key: string): Promise<CassetteEntry>;
  write(key: string, entry: CassetteEntry): Promise<void>;
}

function isNotFound(error: unknown): boolean {
  return error instanceof Error && 'code' in error && (error as NodeJS.ErrnoException).code === 'ENOENT';
}

export function createFileCassetteStore(directory: string): CassetteStore {
  const pathFor = (key: string): string => {
    if (!CASSETTE_KEY.test(key)) {
      throw new Error('Cassette keys must be sha256 hex digests');
    }
    return join(directory, `${key}.json`);
  };
  return {
    async read(key) {
      try {
        return cassetteEntrySchema.parse(JSON.parse(await readFile(pathFor(key), 'utf8')));
      } catch (error) {
        if (isNotFound(error)) {
          throw new CassetteMiss(key);
        }
        throw error;
      }
    },
    async write(key, entry) {
      await mkdir(directory, { recursive: true });
      const target = pathFor(key);
      const temp = `${target}.${randomBytes(4).toString('hex')}.tmp`;
      await writeFile(temp, `${JSON.stringify(cassetteEntrySchema.parse(entry), null, 2)}\n`, 'utf8');
      await rename(temp, target);
    },
  };
}

export function createMemoryCassetteStore(initial: Readonly<Record<string, CassetteEntry>> = {}): CassetteStore {
  const entries = new Map(Object.entries(initial));
  return {
    async read(key) {
      const entry = entries.get(key);
      if (!entry) {
        throw new CassetteMiss(key);
      }
      return entry;
    },
    async write(key, entry) {
      entries.set(key, entry);
    },
  };
}

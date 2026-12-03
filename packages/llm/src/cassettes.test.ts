import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { createFileCassetteStore } from './cassettes';
import type { CassetteEntry } from './cassettes';
import { CassetteMiss } from './errors';

const KEY = 'a'.repeat(64);

const entry: CassetteEntry = {
  task: 'tender.summarize',
  promptVersion: 'v1',
  provider: 'gemini',
  model: 'm',
  tokensIn: 10,
  tokensOut: 5,
  text: '{"ok":true}',
};

describe('file cassette store', () => {
  let dir = '';

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'cassettes-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test('round trips a recorded entry', async () => {
    const store = createFileCassetteStore(join(dir, 'nested'));
    await store.write(KEY, entry);
    await expect(store.read(KEY)).resolves.toEqual(entry);
  });

  test('throws CassetteMiss when nothing was recorded', async () => {
    const store = createFileCassetteStore(dir);
    await expect(store.read('f'.repeat(64))).rejects.toBeInstanceOf(CassetteMiss);
  });

  test('rejects keys that are not sha256 digests', async () => {
    const store = createFileCassetteStore(dir);
    await expect(store.read('../escape')).rejects.toThrow('sha256');
    await expect(store.write('../escape', entry)).rejects.toThrow('sha256');
  });

  test('rejects a cassette file that does not match the schema', async () => {
    const store = createFileCassetteStore(dir);
    await writeFile(join(dir, `${KEY}.json`), JSON.stringify({ text: 1 }));
    await expect(store.read(KEY)).rejects.toThrow();
  });
});

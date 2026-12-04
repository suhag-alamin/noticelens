import pg from 'pg';

export interface AdvisoryLock {
  release(): Promise<void>;
}

export type AcquireAdvisoryLock = (key: string) => Promise<AdvisoryLock | null>;

export function createAdvisoryLockAcquirer(
  connectionString: string,
  onError: (error: Error) => void = () => undefined,
): AcquireAdvisoryLock {
  return async (key) => {
    const client = new pg.Client({ connectionString });
    client.on('error', onError);
    await client.connect();
    try {
      const result = await client.query<{ locked: boolean }>(
        'select pg_try_advisory_lock(hashtext($1)) as locked',
        [key],
      );
      if (!result.rows[0]?.locked) {
        await client.end();
        return null;
      }
    } catch (error) {
      await client.end().catch(() => undefined);
      throw error;
    }
    return {
      release: async () => {
        try {
          await client.query('select pg_advisory_unlock(hashtext($1))', [key]);
        } catch (error) {
          onError(error instanceof Error ? error : new Error('advisory unlock failed'));
        } finally {
          await client.end().catch(() => undefined);
        }
      },
    };
  };
}

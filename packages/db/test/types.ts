export interface TestInfra {
  databaseUrl: string;
  redisUrl: string;
  templateDatabase: string;
}

declare module 'vitest' {
  interface ProvidedContext {
    testInfra: TestInfra;
  }
}

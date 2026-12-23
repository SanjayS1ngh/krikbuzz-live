// Works out which database the tests use.
// Tests NEVER use the real database. Each test worker gets its own database on
// the same Postgres server (krikbuzz_test_1, krikbuzz_test_2, ...), so test files
// can run at the same time without touching each other's rows.
// TEST_DATABASE_URL overrides this: one database, so one worker.

export const TEST_WORKERS = process.env.TEST_DATABASE_URL ? 1 : 6;

export function baseUrl() {
  const url = process.env.DATABASE_PUBLIC_URL || process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      'No database for tests. Run "npm run test:railway" or set TEST_DATABASE_URL.',
    );
  }
  return url;
}

export function testDbName(worker) {
  return `krikbuzz_test_${worker}`;
}

export function testDbUrl(worker) {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  const url = new URL(baseUrl());
  url.pathname = `/${testDbName(worker)}`;
  return url.toString();
}

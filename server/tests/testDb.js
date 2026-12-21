// Works out which database the tests use.
// Tests NEVER use the real database: they use a separate one named krikbuzz_test
// on the same Postgres server. TEST_DATABASE_URL overrides this completely.

export function baseUrl() {
  const url = process.env.DATABASE_PUBLIC_URL || process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      'No database for tests. Run "npm run test:railway" or set TEST_DATABASE_URL.',
    );
  }
  return url;
}

export function testDbUrl() {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  const url = new URL(baseUrl());
  url.pathname = '/krikbuzz_test';
  return url.toString();
}

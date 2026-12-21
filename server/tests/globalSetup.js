import pg from 'pg';
import { baseUrl, testDbUrl } from './testDb.js';

// Runs once before all tests: creates the krikbuzz_test database if needed
// and applies migrations to it.
export async function setup() {
  if (!process.env.TEST_DATABASE_URL) {
    const admin = new pg.Client({ connectionString: baseUrl() });
    await admin.connect();
    const { rows } = await admin.query(
      "SELECT 1 FROM pg_database WHERE datname = 'krikbuzz_test'",
    );
    if (rows.length === 0) await admin.query('CREATE DATABASE krikbuzz_test');
    await admin.end();
  }

  process.env.DATABASE_URL = testDbUrl();
  const { migrate } = await import('../src/db/migrate.js');
  const { closePool } = await import('../src/db/pool.js');
  await migrate();
  await closePool();
}

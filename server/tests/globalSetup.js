import pg from 'pg';
import { TEST_WORKERS, baseUrl, testDbName, testDbUrl } from './testDb.js';

// Runs once before all tests: creates each worker's test database if needed
// and applies migrations to it.
export async function setup() {
  const workers = Array.from({ length: TEST_WORKERS }, (_, i) => i + 1);

  if (!process.env.TEST_DATABASE_URL) {
    const admin = new pg.Client({ connectionString: baseUrl() });
    await admin.connect();
    const { rows } = await admin.query('SELECT datname FROM pg_database');
    const existing = new Set(rows.map((r) => r.datname));
    for (const w of workers) {
      if (!existing.has(testDbName(w))) await admin.query(`CREATE DATABASE ${testDbName(w)}`);
    }
    await admin.end();
  }

  const { migrate } = await import('../src/db/migrate.js');
  const { closePool } = await import('../src/db/pool.js');
  for (const w of workers) {
    process.env.DATABASE_URL = testDbUrl(w);
    await migrate();
    await closePool();
  }
}

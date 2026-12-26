import pg from 'pg';
import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import { closePool, getPool, query } from '../src/db/pool.js';

// Postgres drops connections on restarts and network trouble. Without a listener,
// Node treats that as an uncaught error and stops the whole server.

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterAll(closePool);

async function dropConnection(pid) {
  const other = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await other.connect();
  await other.query('SELECT pg_terminate_backend($1)', [pid]);
  await other.end();
}
const pidOf = async (db) => (await db.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;

it('survives losing an idle connection', async () => {
  await dropConnection(await pidOf({ query }));
  await expect.poll(() => console.error.mock.calls.length).toBeGreaterThan(0);
  expect((await query('SELECT 1 AS ok')).rows[0].ok).toBe(1);
});

it('survives losing a connection that is in use', async () => {
  const client = await getPool().connect();
  await dropConnection(await pidOf(client));
  await expect.poll(() => console.error.mock.calls.length).toBeGreaterThan(0);
  client.release(true);
  expect((await query('SELECT 1 AS ok')).rows[0].ok).toBe(1);
});

import pg from 'pg';

// One shared connection pool for the whole server.
// A pool keeps a few open connections and reuses them, which is much
// faster than opening a new database connection for every request.
let pool;

export function getPool() {
  if (!pool) {
    if (!process.env.DATABASE_URL) {
      throw new Error('DATABASE_URL is not set');
    }
    pool = new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      max: 10, // at most 10 connections open at once
      keepAlive: true, // the simulator's lock connection stays open for hours
    });
    // Without these listeners, a dropped connection would stop the whole server.
    // The pool replaces it; a query that was running fails as usual.
    pool.on('error', (err) => console.error('Idle DB connection lost:', err.message));
    pool.on('connect', (client) => client.on('error', (err) => console.error('DB connection lost:', err.message)));
  }
  return pool;
}

// Shortcut: run one SQL statement. Always pass values as params
// ($1, $2 ...) so pg escapes them. Never build SQL by joining strings:
// that is how SQL injection happens.
export function query(text, params) {
  return getPool().query(text, params);
}

export async function closePool() {
  if (pool) {
    await pool.end();
    pool = undefined;
  }
}

// Runs several statements as one: all of them are saved, or none.
export async function transaction(work) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    client.release();
    return result;
  } catch (err) {
    // If even ROLLBACK fails the connection is broken: release(true) throws it away.
    const broken = await client.query('ROLLBACK').then(() => false, () => true);
    client.release(broken);
    throw err;
  }
}

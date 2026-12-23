import pg from 'pg';

// Local development without installing Postgres: "npm run dev:railway".
// Uses a separate krikbuzz_dev database on the Railway Postgres server, so the
// local simulator plays its own match and never touches the live one.
const base = process.env.DATABASE_PUBLIC_URL;
if (!base) throw new Error('Run this with: npm run dev:railway');

const admin = new pg.Client({ connectionString: base });
await admin.connect();
const { rows } = await admin.query("SELECT 1 FROM pg_database WHERE datname = 'krikbuzz_dev'");
if (rows.length === 0) await admin.query('CREATE DATABASE krikbuzz_dev');
await admin.end();

const url = new URL(base);
url.pathname = '/krikbuzz_dev';
process.env.DATABASE_URL = url.toString();
process.env.JWT_SECRET = 'local-development-only';
process.env.PORT = '3000';

await import('../src/index.js');

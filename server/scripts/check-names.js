import pg from 'pg';
import { breaksRules, cleanText } from '../src/chat/rules.js';

// Lists accounts whose name would be refused today, because it was saved before
// names were checked. Only reads: it changes nothing.
//   railway run --service Postgres -- node scripts/check-names.js     (from server/)
const db = new pg.Client({ connectionString: process.env.DATABASE_PUBLIC_URL || process.env.DATABASE_URL });
await db.connect();
const { rows } = await db.query('SELECT id, name FROM users ORDER BY id');
await db.end();

const bad = rows.map((u) => ({ ...u, problem: cleanText(u.name) ? breaksRules(u.name) : 'empty' })).filter((u) => u.problem);
for (const u of bad) console.log(`user ${u.id}  ${u.problem}  ${JSON.stringify(u.name)}`);
console.log(`${bad.length} of ${rows.length} names need a look`);

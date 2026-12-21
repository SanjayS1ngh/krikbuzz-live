import { query } from './pool.js';

// All SQL for the users table lives here, so routes never write SQL directly.

// The shape we send to clients. Note: no password_hash.
export function publicUser(row) {
  return { id: row.id, email: row.email, name: row.name, role: row.role };
}

export async function findUserByEmail(email) {
  const { rows } = await query('SELECT * FROM users WHERE email = $1', [email]);
  return rows[0] || null;
}

// Returns the new user, or null if the email is already taken.
// ON CONFLICT DO NOTHING lets the UNIQUE constraint decide, which is safe even
// when two signups with the same email arrive at the same moment.
export async function createUser({ email, passwordHash, name, role = 'fan' }) {
  const { rows } = await query(
    `INSERT INTO users (email, password_hash, name, role)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (email) DO NOTHING
     RETURNING *`,
    [email, passwordHash, name, role],
  );
  return rows[0] || null;
}

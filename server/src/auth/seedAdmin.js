import { createUser, findUserByEmail } from '../db/users.js';
import { hashPassword } from './password.js';

// The ONLY way an admin account is created: the server reads ADMIN_EMAIL and
// ADMIN_PASSWORD from its environment (Railway variables) at startup and creates
// that account if it doesn't exist yet. There is no API to become admin.
export async function seedAdmin() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) {
    console.warn('ADMIN_EMAIL / ADMIN_PASSWORD not set: no admin account seeded');
    return;
  }
  if (await findUserByEmail(email)) return; // already exists: leave it alone

  await createUser({
    email,
    passwordHash: await hashPassword(password),
    name: 'Admin',
    role: 'admin',
  });
  console.log(`Seeded admin account ${email}`);
}

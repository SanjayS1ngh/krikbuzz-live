import bcrypt from 'bcryptjs';

// bcrypt cost factor: each +1 doubles the work. 10 takes roughly 50-100 ms,
// slow enough to make brute-forcing a leaked hash expensive, fast enough for logins.
const ROUNDS = 10;

export function hashPassword(password) {
  return bcrypt.hash(password, ROUNDS); // a random salt is generated and stored inside the hash
}

export function verifyPassword(password, hash) {
  return bcrypt.compare(password, hash);
}

// A real hash of a random string. Login compares against this when the email
// doesn't exist, so "unknown email" takes as long as "wrong password" and an
// attacker can't discover which emails are registered by timing the response.
export const DUMMY_HASH = bcrypt.hashSync('not-a-real-password-' + Math.random(), ROUNDS);

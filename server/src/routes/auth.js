import { Router } from 'express';
import { createUser, findUserByEmail, publicUser } from '../db/users.js';
import { DUMMY_HASH, hashPassword, verifyPassword } from '../auth/password.js';
import { signToken } from '../auth/tokens.js';
import { normaliseEmail } from '../auth/email.js';
import { loginLimits, signupLimit } from '../auth/limits.js';
import { requireAuth } from '../auth/middleware.js';
import { breaksRules, cleanText } from '../chat/rules.js';
import { query } from '../db/pool.js';

export const authRouter = Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// POST /api/auth/signup {email, password, name} -> 201 { token, user }
authRouter.post('/signup', signupLimit, async (req, res) => {
  const email = normaliseEmail(req.body?.email);
  const password = req.body?.password;
  const name = cleanText(req.body?.name);

  // Validate everything before touching the database.
  if (!EMAIL_RE.test(email) || email.length > 254) {
    return res.status(400).json({ error: 'A valid email is required' });
  }
  if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72) {
    // bcrypt ignores everything after 72 bytes. A Hindi letter takes 3 bytes, an English one 1.
    return res.status(400).json({ error: 'Password must be 8-72 characters (about 24 in Hindi and other Indian scripts)' });
  }
  if (name.length < 1 || name.length > 50) {
    return res.status(400).json({ error: 'Name must be 1-50 characters' });
  }
  if (breaksRules(name)) { // other fans see it in the chat and on the leaderboard
    return res.status(400).json({ error: "That name can't be used. Please choose another" });
  }

  // Role is NEVER read from the request: signup always creates a fan.
  const user = await createUser({ email, passwordHash: await hashPassword(password), name });
  if (!user) {
    return res.status(409).json({ error: 'An account with this email already exists' });
  }
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
});

// POST /api/auth/login {email, password} -> 200 { token, user }
authRouter.post('/login', loginLimits, async (req, res) => {
  const email = normaliseEmail(req.body?.email);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  const user = email ? await findUserByEmail(email) : null;
  // Always run bcrypt (against a dummy hash if no user) so both failure cases take the same time.
  const ok = await verifyPassword(password, user ? user.password_hash : DUMMY_HASH);

  if (!user || !ok) {
    // Same message for "no such email" and "wrong password".
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  res.json({ token: signToken(user), user: publicUser(user) });
});

// GET /api/auth/me -> the logged-in user (handy for the web app on page load)
authRouter.get('/me', requireAuth, async (req, res) => {
  const { rows } = await query('SELECT * FROM users WHERE id = $1', [req.user.id]);
  if (!rows[0]) return res.status(401).json({ error: 'User no longer exists' });
  res.json({ user: publicUser(rows[0]) });
});

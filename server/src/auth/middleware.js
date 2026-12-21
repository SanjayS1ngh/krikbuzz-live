import { verifyToken } from './tokens.js';

// Reads "Authorization: Bearer <token>" and puts { id, role } on req.user.
// No token or a bad token -> 401 Unauthorized ("we don't know who you are").
export function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Missing or malformed Authorization header' });
  }
  const user = verifyToken(token);
  if (!user) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
  req.user = user;
  next();
}

// Use after requireAuth. Wrong role -> 403 Forbidden
// ("we know who you are, and you're not allowed").
// Usage: router.post('/x', requireAuth, requireRole('admin'), handler)
export function requireRole(role) {
  return (req, res, next) => {
    if (req.user?.role !== role) {
      return res.status(403).json({ error: `Requires ${role} role` });
    }
    next();
  };
}

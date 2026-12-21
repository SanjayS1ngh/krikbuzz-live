import jwt from 'jsonwebtoken';

const EXPIRES_IN = '7d';

function secret() {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error('JWT_SECRET is not set');
  return s;
}

// The token carries who the user is (sub = user id) and their role.
// It is signed with JWT_SECRET: if anyone edits the payload (e.g. role -> admin),
// the signature no longer matches and verifyToken rejects it.
export function signToken(user) {
  return jwt.sign({ sub: String(user.id), role: user.role }, secret(), {
    expiresIn: EXPIRES_IN,
    algorithm: 'HS256',
  });
}

// Returns { id, role } for a valid token, or null if it is invalid or expired.
export function verifyToken(token) {
  try {
    // Pinning the algorithm stops "alg: none" style token forgery.
    const payload = jwt.verify(token, secret(), { algorithms: ['HS256'] });
    return { id: Number(payload.sub), role: payload.role };
  } catch {
    return null;
  }
}

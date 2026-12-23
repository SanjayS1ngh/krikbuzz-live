import { getMatch } from '../db/balls.js';

// Looks up :id and puts the match on req.match, or answers 404.
export async function loadMatch(req, res, next) {
  const match = await getMatch(req.params.id);
  if (!match) return res.status(404).json({ error: 'Match not found' });
  req.match = match;
  next();
}

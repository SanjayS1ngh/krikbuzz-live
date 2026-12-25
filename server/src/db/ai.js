import { plainLine } from '../cricket/words.js';
import { publicBall } from './balls.js';
import { query, transaction } from './pool.js';
import { waitTime } from './rateLimit.js';

// All SQL for the commentary and "Ask the match".

// lines: [{ seq, text }]
export async function saveCommentary(matchId, lines) {
  await query(
    `INSERT INTO commentary (match_id, seq, body)
     SELECT $1, * FROM unnest($2::int[], $3::text[]) ON CONFLICT DO NOTHING`,
    [matchId, lines.map((l) => l.seq), lines.map((l) => l.text)],
  );
}

// One line for every ball after `since`, in order: the AI's, or else a plain one.
export async function commentarySince(matchId, since, limit) {
  const { rows } = await query(
    `SELECT b.*, c.body FROM balls b LEFT JOIN commentary c USING (match_id, seq)
     WHERE b.match_id = $1 AND b.seq > $2 ORDER BY b.seq LIMIT $3`,
    [matchId, since, limit],
  );
  return rows.map((row) => ({
    seq: row.seq, text: row.body ?? plainLine(publicBall(row)), by: row.body ? 'ai' : 'template',
  }));
}

// Returns { id } or { retryAfterMs }.
export function reserveQuestion({ matchId, userId, question, limit, windowMs }) {
  return transaction(async (db) => {
    const retryAfterMs = await waitTime(db, 'questions', { userId, limit, windowMs });
    if (retryAfterMs) return { retryAfterMs };
    const { rows } = await db.query(
      'INSERT INTO questions (match_id, user_id, question) VALUES ($1, $2, $3) RETURNING id',
      [matchId, userId, question],
    );
    return { id: rows[0].id };
  });
}

export async function saveAnswer(id, answer) {
  await query('UPDATE questions SET answer = $2 WHERE id = $1', [id, answer]);
}

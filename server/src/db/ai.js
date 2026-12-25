import { plainLine } from '../cricket/words.js';
import { publicBall } from './balls.js';
import { query, transaction } from './pool.js';
import { waitTime } from './rateLimit.js';

// All SQL for the commentary and "Ask the match".

export async function saveCommentary(matchId, seq, text) {
  await query('INSERT INTO commentary (match_id, seq, body) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [matchId, seq, text]);
}

export async function loadPhrases() {
  return (await query('SELECT kind, body FROM phrases ORDER BY id')).rows;
}

export async function savePhrases(kind, lines) {
  await query('INSERT INTO phrases (kind, body) SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING', [kind, lines]);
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

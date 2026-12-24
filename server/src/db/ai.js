import { query, transaction } from './pool.js';
import { waitTime } from './rateLimit.js';

// All SQL for the commentary and "Ask the match".

export async function saveCommentary(matchId, { innings, over, text, by }) {
  const { rows } = await query(
    `INSERT INTO commentary (match_id, innings, over_number, body, written_by) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (match_id, innings, over_number) DO NOTHING RETURNING *`,
    [matchId, innings, over, text, by],
  );
  return rows[0] ? publicLine(rows[0]) : null;
}

// The newest lines first. 40 = a whole game.
export async function recentCommentary(matchId, limit = 40) {
  const { rows } = await query(
    'SELECT * FROM commentary WHERE match_id = $1 ORDER BY innings DESC, over_number DESC LIMIT $2',
    [matchId, limit],
  );
  return rows.map(publicLine);
}

function publicLine(row) {
  return { innings: row.innings, over: row.over_number, text: row.body, by: row.written_by };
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

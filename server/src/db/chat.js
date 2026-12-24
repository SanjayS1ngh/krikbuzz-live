import { query, transaction } from './pool.js';

// All SQL for the fan chat.

// Any fixed number works: it keeps these locks apart from other advisory locks.
const RATE_LOCK = 727003;

// Checks the rate limit and stores the message as 'pending', in one step.
// Returns { id } or { retryAfterMs }.
//
// The lock makes one fan's messages take turns. Without it, ten sent at the same
// moment would all count the same "0 so far" and all get in. It lives in Postgres,
// so the limit also holds with more than one server.
export function reserveMessage({ matchId, userId, body, limit, windowMs }) {
  return transaction(async (db) => {
    await db.query('SELECT pg_advisory_xact_lock($1, $2)', [RATE_LOCK, userId]);
    // The limit-th newest message: if it is still inside the window, the fan is at the limit.
    const { rows: [nth] } = await db.query(
      `SELECT ($2 - EXTRACT(EPOCH FROM clock_timestamp() - created_at) * 1000)::float8 AS "leftMs"
       FROM chat_messages WHERE user_id = $1
       ORDER BY created_at DESC OFFSET $3 LIMIT 1`,
      [userId, windowMs, limit - 1],
    );
    if (nth?.leftMs > 0) return { retryAfterMs: nth.leftMs };
    const { rows } = await db.query(
      'INSERT INTO chat_messages (match_id, user_id, body) VALUES ($1, $2, $3) RETURNING id',
      [matchId, userId, body],
    );
    return { id: rows[0].id };
  });
}

// Records the moderation verdict. Returns the message in the shape fans receive.
export async function finishMessage(id, { allowed, reason = null, by }) {
  const { rows } = await query(
    `UPDATE chat_messages c SET status = $2, reason = $3, moderated_by = $4
     FROM users u WHERE c.id = $1 AND u.id = c.user_id
     RETURNING c.*, u.name`,
    [id, allowed ? 'visible' : 'blocked', reason, by],
  );
  return publicMessage(rows[0]);
}

// The newest visible messages, oldest first (the order they are read in).
export async function recentMessages(matchId, limit = 50) {
  const { rows } = await query(
    `SELECT c.*, u.name FROM chat_messages c JOIN users u ON u.id = c.user_id
     WHERE c.match_id = $1 AND c.status = 'visible' ORDER BY c.id DESC LIMIT $2`,
    [matchId, limit],
  );
  return rows.reverse().map(publicMessage);
}

function publicMessage(row) {
  return {
    id: row.id,
    matchId: row.match_id,
    userId: row.user_id,
    name: row.name,
    text: row.body,
    createdAt: row.created_at,
  };
}

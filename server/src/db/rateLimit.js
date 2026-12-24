// "At most `limit` rows per user in any `windowMs`", for tables with user_id and created_at.
// Call it inside a transaction, just before inserting the new row.
// Returns how many ms to wait, or 0 if the user may go ahead.
//
// The lock makes one fan's requests take turns. Without it, ten sent at the same
// moment would all count the same "0 so far" and all get in. It lives in Postgres,
// so the limit also holds with more than one server.
const LOCKS = { chat_messages: 727003, questions: 727004 }; // table -> its own lock number

export async function waitTime(db, table, { userId, limit, windowMs }) {
  if (!LOCKS[table]) throw new Error(`No rate limit for ${table}`); // the name goes into the SQL
  await db.query('SELECT pg_advisory_xact_lock($1, $2)', [LOCKS[table], userId]);
  // The limit-th newest row: if it is still inside the window, the fan is at the limit.
  const { rows: [nth] } = await db.query(
    `SELECT ($2 - EXTRACT(EPOCH FROM clock_timestamp() - created_at) * 1000)::float8 AS "leftMs"
     FROM ${table} WHERE user_id = $1
     ORDER BY created_at DESC OFFSET $3 LIMIT 1`,
    [userId, windowMs, limit - 1],
  );
  return Math.max(nth?.leftMs ?? 0, 0);
}

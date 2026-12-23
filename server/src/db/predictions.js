import { query, transaction } from './pool.js';
import { BUCKETS, nextOver, pointsFor } from '../cricket/predictions.js';

// All SQL for predictions and the leaderboard.

// Saves a guess. Returns { prediction } or { error, open }, where open is the
// over that can be predicted right now.
//
// The lock must be exact: no guess may get in once the over's first ball is
// saved. So both sides take a lock on the match row first. Guesses share it
// (many at once); saving a ball needs it alone (see insertBall). Whoever is
// second waits, and then sees what the first one wrote.
export function savePrediction({ matchId, userId, innings, over, bucket, oversPerInnings }) {
  return transaction(async (db) => {
    await db.query('SELECT 1 FROM matches WHERE id = $1 FOR SHARE', [matchId]);
    const { rows: [last] } = await db.query(
      `SELECT innings, over_number AS "over", innings_complete AS "inningsComplete"
       FROM balls WHERE match_id = $1 ORDER BY seq DESC LIMIT 1`,
      [matchId],
    );
    const open = nextOver(last ?? null, oversPerInnings);
    const difference = innings - open.innings || over - open.over;
    if (difference < 0) return { error: 'locked', open };
    if (difference > 0) return { error: 'not-open', open };

    const { rows } = await db.query(
      `INSERT INTO predictions (match_id, user_id, innings, over_number, bucket)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (match_id, user_id, innings, over_number) DO NOTHING
       RETURNING *`,
      [matchId, userId, innings, over, bucket],
    );
    return rows[0] ? { prediction: publicPrediction(rows[0]) } : { error: 'duplicate', open };
  });
}

// Scores every guess for an over that just ended. Runs inside the same
// transaction as the ball that ended it: either both are saved or neither is,
// so a crash can never leave an over unscored. Returns how many guesses changed.
export async function settleOver(db, matchId, ball) {
  const { rows: [{ runs }] } = await db.query(
    `SELECT SUM(runs_bat + extras)::int AS runs FROM balls
     WHERE match_id = $1 AND innings = $2 AND over_number = $3`,
    [matchId, ball.innings, ball.over],
  );
  const scored = await db.query(
    `UPDATE predictions
     SET over_runs = $4, points = CASE bucket WHEN '0-5' THEN $5::int WHEN '6-10' THEN $6::int ELSE $7::int END
     WHERE match_id = $1 AND innings = $2 AND over_number = $3 AND points IS NULL AND NOT void`,
    [matchId, ball.innings, ball.over, runs, ...BUCKETS.map((b) => pointsFor(b, runs))],
  );
  if (!ball.inningsComplete) return scored.rowCount;

  // All out, or the chase is won: guesses for later overs of this innings don't count.
  const voided = await db.query(
    `UPDATE predictions SET void = true
     WHERE match_id = $1 AND innings = $2 AND over_number > $3 AND points IS NULL AND NOT void`,
    [matchId, ball.innings, ball.over],
  );
  return scored.rowCount + voided.rowCount;
}

// Most points first; equal points are split by the number of exact guesses.
const BOARD = `
  SELECT p.user_id AS "userId", u.name,
         COALESCE(SUM(p.points), 0)::int AS points,
         COUNT(p.points)::int AS predictions,
         COUNT(*) FILTER (WHERE p.points = 10)::int AS correct,
         RANK() OVER (ORDER BY COALESCE(SUM(p.points), 0) DESC,
                               COUNT(*) FILTER (WHERE p.points = 10) DESC)::int AS rank
  FROM predictions p JOIN users u ON u.id = p.user_id
  WHERE p.match_id = $1
  GROUP BY p.user_id, u.name`;

export async function leaderboard(matchId, limit = 50) {
  const { rows } = await query(`${BOARD} ORDER BY rank, p.user_id LIMIT $2`, [matchId, limit]);
  return rows;
}

export async function standingOf(matchId, userId) {
  const { rows } = await query(`SELECT * FROM (${BOARD}) board WHERE "userId" = $2`, [matchId, userId]);
  return rows[0] ?? null;
}

export async function predictionsOf(matchId, userId, limit = 10) {
  const { rows } = await query(
    'SELECT * FROM predictions WHERE match_id = $1 AND user_id = $2 ORDER BY innings DESC, over_number DESC LIMIT $3',
    [matchId, userId, limit],
  );
  return rows.map(publicPrediction);
}

function publicPrediction(row) {
  return {
    id: row.id,
    matchId: row.match_id,
    innings: row.innings,
    over: row.over_number,
    bucket: row.bucket,
    status: row.void ? 'void' : row.points === null ? 'pending' : 'scored',
    overRuns: row.over_runs,
    points: row.points,
  };
}

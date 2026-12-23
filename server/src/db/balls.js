import { query, transaction } from './pool.js';
import { settleOver } from './predictions.js';
import { oversString, runRate } from '../cricket/engine.js';

// All SQL for matches and balls.

export async function listMatches() {
  const { rows } = await query('SELECT * FROM matches ORDER BY created_at');
  return rows;
}

export async function getMatch(id) {
  const { rows } = await query('SELECT * FROM matches WHERE id = $1', [id]);
  return rows[0] || null;
}

// Saves a ball and, if it ends the over, scores the predictions for that over.
// Returns { row, settled }: the stored ball and how many predictions were scored.
export function insertBall(matchId, seq, b) {
  return transaction(async (db) => {
    // Wait for guesses being saved right now, and hold off new ones, so the
    // first ball of an over locks it exactly (see savePrediction).
    await db.query('SELECT 1 FROM matches WHERE id = $1 FOR NO KEY UPDATE', [matchId]);
    const row = await insertRow(db, matchId, seq, b);
    const settled = b.overEnded || b.inningsComplete ? await settleOver(db, matchId, b) : 0;
    return { row, settled };
  });
}

async function insertRow(db, matchId, seq, b) {
  const { rows } = await db.query(
    `INSERT INTO balls (match_id, seq, innings, over_number, ball_in_over, is_legal,
       batting_team, bowling_team, batter, non_striker, bowler, runs_bat, extras, extra_type,
       wicket, dismissed, total_runs, total_wickets, legal_balls, target, innings_complete)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
     RETURNING *`,
    [matchId, seq, b.innings, b.over, b.ballInOver, b.legal, b.battingTeam, b.bowlingTeam,
      b.batter, b.nonStriker, b.bowler, b.runsBat, b.extras, b.extraType, b.wicket, b.dismissed,
      b.runs, b.wickets, b.legalBalls, b.target, b.inningsComplete],
  );
  return rows[0];
}

// Every ball after `since`, oldest first. Capped by `limit` so one request
// can't pull days of balls at once; hasMore tells the client to ask again.
export async function ballsSince(matchId, since, limit) {
  const { rows } = await query(
    'SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq LIMIT $3',
    [matchId, since, limit + 1],
  );
  return { rows: rows.slice(0, limit), hasMore: rows.length > limit };
}

export async function lastBall(matchId) {
  const { rows } = await query(
    'SELECT * FROM balls WHERE match_id = $1 ORDER BY seq DESC LIMIT 1',
    [matchId],
  );
  return rows[0] || null;
}

// The seq of the first ball of an innings, or null if it hasn't started.
export async function inningsStartSeq(matchId, innings) {
  const { rows } = await query(
    'SELECT seq FROM balls WHERE match_id = $1 AND innings = $2 ORDER BY seq LIMIT 1',
    [matchId, innings],
  );
  return rows[0]?.seq ?? null;
}

export async function inningsBalls(matchId, innings) {
  const { rows } = await query(
    'SELECT * FROM balls WHERE match_id = $1 AND innings = $2 ORDER BY seq',
    [matchId, innings],
  );
  return rows;
}

// The JSON shape fans receive for one ball, over HTTP and WebSocket alike.
export function publicBall(row) {
  return {
    type: 'ball',
    matchId: row.match_id,
    seq: row.seq,
    innings: row.innings,
    game: Math.ceil(row.innings / 2),
    inningsInGame: row.innings % 2 === 1 ? 1 : 2,
    over: row.over_number,
    ballInOver: row.ball_in_over,
    legal: row.is_legal,
    battingTeam: row.batting_team,
    bowlingTeam: row.bowling_team,
    batter: row.batter,
    nonStriker: row.non_striker,
    bowler: row.bowler,
    runsBat: row.runs_bat,
    extras: row.extras,
    extraType: row.extra_type,
    wicket: row.wicket,
    dismissed: row.dismissed,
    score: {
      runs: row.total_runs,
      wickets: row.total_wickets,
      overs: oversString(row.legal_balls),
      runRate: runRate(row.total_runs, row.legal_balls),
      target: row.target,
    },
    inningsComplete: row.innings_complete,
    at: row.created_at,
  };
}

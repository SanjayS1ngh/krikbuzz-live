import { applyBall, newInnings } from './engine.js';

// Turns a stored ball row back into the delivery that produced it.
export function rowToDelivery(row) {
  return {
    bowler: row.bowler,
    runsBat: row.runs_bat,
    extraType: row.extra_type,
    extraRuns: row.extras,
    wicket: row.wicket,
  };
}

// Rebuilds an innings' full state (batters, bowlers, who's on strike) by
// replaying its stored balls through the same rules that created them.
// Used after a restart, and to build the scorecard.
export function replayInnings(rows, oversPerInnings) {
  if (rows.length === 0) return null;
  const first = rows[0];
  let state = newInnings({
    innings: first.innings,
    battingTeam: first.batting_team,
    bowlingTeam: first.bowling_team,
    target: first.target,
    oversPerInnings,
  });
  for (const row of rows) {
    state = applyBall(state, rowToDelivery(row)).state;
  }
  return state;
}

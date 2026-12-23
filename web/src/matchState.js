import { applyBall, newInnings } from '../../server/src/cricket/engine.js';

// Everything the match screen shows, worked out from the balls alone.
// It uses the SAME rules engine as the server, so a batter's or bowler's figures
// here always agree with the server's, and no extra request is needed per ball.

const MAX_BALLS = 400; // more than a full game; older balls are dropped

export function newMatchState(oversPerInnings) {
  return {
    oversPerInnings,
    lastSeq: 0,
    balls: [], // oldest first
    innings: {}, // innings number -> engine state, for the current game only
  };
}

// Adds balls in seq order. Balls we already have are ignored, so a replay that
// overlaps what's on screen is harmless.
export function addBalls(state, incoming) {
  const fresh = incoming.filter((b) => b.seq > state.lastSeq);
  if (fresh.length === 0) return state;

  let innings = { ...state.innings };
  for (const ball of fresh) {
    const before = innings[ball.innings] ?? newInnings({
      innings: ball.innings,
      battingTeam: ball.battingTeam,
      bowlingTeam: ball.bowlingTeam,
      target: ball.score.target,
      oversPerInnings: state.oversPerInnings,
    });
    innings[ball.innings] = applyBall(before, toDelivery(ball)).state;
  }

  const last = fresh.at(-1);
  innings = Object.fromEntries(
    Object.entries(innings).filter(([n]) => Math.ceil(n / 2) === last.game),
  );
  return {
    ...state,
    innings,
    lastSeq: last.seq,
    balls: [...state.balls, ...fresh].slice(-MAX_BALLS),
  };
}

function toDelivery(ball) {
  return {
    bowler: ball.bowler,
    runsBat: ball.runsBat,
    extraType: ball.extraType,
    extraRuns: ball.extras,
    wicket: ball.wicket,
  };
}

// Groups balls into overs, newest over first and newest ball first inside it.
export function groupOvers(balls) {
  const overs = [];
  for (const ball of balls) {
    const key = `${ball.innings}-${ball.over}`;
    if (overs.at(-1)?.key !== key) {
      overs.push({ key, innings: ball.innings, over: ball.over, battingTeam: ball.battingTeam, runs: 0, wickets: 0, balls: [] });
    }
    const over = overs.at(-1);
    over.balls.push(ball);
    over.runs += ball.runsBat + ball.extras;
    if (ball.wicket) over.wickets += 1;
    over.score = ball.score;
  }
  return overs.reverse().map((o) => ({ ...o, balls: o.balls.toReversed() }));
}

import { config } from '../config.js';
import { oversString, runRate } from '../cricket/engine.js';
import { replayInnings } from '../cricket/replay.js';
import { ballNumber, ballOutcome, chaseText, teamName } from '../cricket/words.js';
import { inningsBalls, lastBall, publicBall } from '../db/balls.js';

// The facts the AI is given. Our own rules engine works out every number;
// the AI only puts them into words, so it has no sums to get wrong.

const nameBall = (b) => `${ballNumber(b)} ${b.bowler} to ${b.batter}: ${ballOutcome(b)}`;
const runsOf = (balls) => balls.reduce((sum, b) => sum + b.runsBat + b.extras, 0);
const situation = (ball) => ({
  score: `${teamName(ball.battingTeam)} ${ball.score.runs}/${ball.score.wickets} after ${ball.score.overs} overs`,
  runRate: ball.score.runRate,
  chase: chaseText(ball, config.oversPerInnings) ?? 'First innings, no target yet',
});

// The whole current game, for "Ask the match". null before the first ball.
export async function gameFacts(matchId) {
  const last = await lastBall(matchId);
  if (!last) return null;
  const first = last.innings % 2 === 1 ? last.innings : last.innings - 1;
  const both = [await inningsBalls(matchId, first)];
  if (last.innings !== first) both.push(await inningsBalls(matchId, last.innings));
  // Balls may have been bowled between those reads: the newest one we hold is "now".
  const now = publicBall(both.at(-1).at(-1));
  return {
    seq: now.seq,
    facts: {
      now: {
        ...situation(now),
        oversPerInnings: config.oversPerInnings,
        inningsFinished: now.inningsComplete,
        lastBalls: both.at(-1).slice(-12).map((r) => nameBall(publicBall(r))),
      },
      innings: both.map(inningsFacts),
    },
  };
}

function inningsFacts(rows) {
  const state = replayInnings(rows, config.oversPerInnings);
  const balls = rows.map(publicBall);
  return {
    batting: teamName(state.battingTeam),
    bowling: teamName(state.bowlingTeam),
    total: `${state.runs}/${state.wickets} in ${oversString(state.legalBalls)} overs`,
    target: state.target,
    extras: balls.reduce((sum, b) => sum + b.extras, 0),
    batters: Object.entries(state.batters).map(([name, b]) => ({
      name, runs: b.runs, balls: b.balls, fours: b.fours, sixes: b.sixes,
      strikeRate: b.balls ? Math.round((b.runs * 1000) / b.balls) / 10 : null,
      status: b.out ? 'out' : name === state.striker ? 'on strike' : 'not out',
    })),
    bowlers: Object.entries(state.bowlers).map(([name, b]) => ({
      name, overs: oversString(b.balls), runs: b.runs, wickets: b.wickets, economy: runRate(b.runs, b.balls),
    })),
    wickets: balls.filter((b) => b.wicket).map((b) => `${b.score.wickets}-${b.score.runs}: ${b.dismissed}, ${b.wicket}, bowler ${b.bowler}, ball ${ballNumber(b)}`),
    runsPerOver: overs(balls).map(runsOf),
  };
}

function overs(balls) {
  const list = [];
  for (const ball of balls) (list[ball.over - 1] ??= []).push(ball);
  return list;
}

// One finished over, for the commentary.
export async function overFacts(ball) {
  const rows = await inningsBalls(ball.matchId, ball.innings);
  const balls = rows.filter((r) => r.seq <= ball.seq).map(publicBall).filter((b) => b.over === ball.over);
  return {
    over: ball.over,
    bowler: ball.bowler,
    runsInOver: runsOf(balls),
    wicketsInOver: balls.filter((b) => b.wicket).length,
    balls: balls.map(nameBall),
    ...situation(ball),
  };
}

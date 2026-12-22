import { battingOrder } from './teams.js';

// The cricket rules, as pure functions: no database, no timers, no randomness.
// Given the innings state and one delivery, applyBall returns the new state.
// Same input -> same output, which makes the scoreboard easy to test and to
// rebuild after a restart (replay every ball of the innings through applyBall).

export const BALLS_PER_OVER = 6;
export const MAX_WICKETS = 10;

// A "delivery" is what happened on one ball:
//   bowler     who bowled it
//   runsBat    runs scored off the bat (0 for a wide)
//   extraType  null | 'wide' | 'noball' | 'bye' | 'legbye'
//   extraRuns  wide: total wide runs (at least 1); noball: 1 (the penalty);
//              bye / legbye: runs taken; otherwise 0
//   wicket     null, or how the striker was out: 'bowled' | 'caught' | 'lbw' | 'stumped'

export function newInnings({ innings, battingTeam, bowlingTeam, target = null, oversPerInnings }) {
  const order = battingOrder(battingTeam);
  return {
    innings, // counts up forever: 1, 2, 3, ... (the demo match loops)
    battingTeam,
    bowlingTeam,
    target, // runs needed to win (second innings of a game only)
    oversPerInnings,
    runs: 0,
    wickets: 0,
    legalBalls: 0, // wides and no-balls are NOT legal balls
    striker: order[0],
    nonStriker: order[1],
    nextBatter: 2, // index in the batting order of the next batter in
    batters: {
      [order[0]]: newBatter(),
      [order[1]]: newBatter(),
    },
    bowlers: {},
    bowler: null, // bowler of the current over; null between overs
    lastOverBowler: null, // a bowler can't bowl two overs in a row
    complete: false,
  };
}

function newBatter() {
  return { runs: 0, balls: 0, fours: 0, sixes: 0, out: false };
}

function newBowler() {
  return { balls: 0, runs: 0, wickets: 0 };
}

export function isLegal(extraType) {
  return extraType !== 'wide' && extraType !== 'noball';
}

// Returns { state, ball }: the new innings state, and a record of this ball
// (who faced it, which over, the score after it) ready to be stored.
export function applyBall(prev, delivery) {
  if (prev.complete) throw new Error('Innings is already complete');

  const s = structuredClone(prev);
  const { bowler, extraType = null, wicket = null } = delivery;
  const legal = isLegal(extraType);
  const runsBat = extraType === 'wide' ? 0 : delivery.runsBat || 0;
  const extraRuns = delivery.extraRuns || 0;
  const total = runsBat + extraRuns;

  // The over this ball belongs to, counted from 1 (the first over is over 1).
  const over = Math.floor(prev.legalBalls / BALLS_PER_OVER) + 1;
  const striker = prev.striker;

  // --- team score ---
  s.runs += total;
  if (legal) s.legalBalls += 1;

  // --- batter: runs off the bat; a wide is not a ball faced, a no-ball is ---
  const bat = s.batters[striker];
  bat.runs += runsBat;
  if (extraType !== 'wide') bat.balls += 1;
  if (runsBat === 4) bat.fours += 1;
  if (runsBat === 6) bat.sixes += 1;

  // --- bowler: charged for runs off the bat, wides and no-balls, not byes ---
  s.bowler = bowler;
  s.bowlers[bowler] ||= newBowler();
  const bowl = s.bowlers[bowler];
  bowl.runs += runsBat + (extraType === 'wide' || extraType === 'noball' ? extraRuns : 0);
  if (legal) bowl.balls += 1;

  // --- wicket (never on a no-ball or wide in this simulator) ---
  let dismissed = null;
  if (wicket && legal) {
    dismissed = striker;
    bat.out = true;
    s.wickets += 1;
    bowl.wickets += 1;
    if (s.wickets < MAX_WICKETS) {
      const incoming = battingOrder(s.battingTeam)[s.nextBatter];
      s.nextBatter += 1;
      s.batters[incoming] = newBatter();
      s.striker = incoming; // the new batter faces the next ball
    } else {
      s.striker = null; // all out
    }
  }

  // --- change ends: an odd number of runs actually run swaps the batters ---
  const runsRun =
    extraType === 'wide' ? extraRuns - 1 : extraType === 'bye' || extraType === 'legbye' ? extraRuns : runsBat;
  if (runsRun % 2 === 1) swapStrike(s);

  // --- end of over: batters swap ends, the bowler must change ---
  const overEnded = legal && s.legalBalls % BALLS_PER_OVER === 0;
  if (overEnded) {
    swapStrike(s);
    s.lastOverBowler = bowler;
    s.bowler = null;
  }

  // --- is the innings over? ---
  s.complete =
    s.wickets >= MAX_WICKETS ||
    s.legalBalls >= s.oversPerInnings * BALLS_PER_OVER ||
    (s.target !== null && s.runs >= s.target);

  const ball = {
    innings: s.innings,
    over,
    // Position in the over: the legal-ball number (a wide in the middle of
    // the over shares the number of the legal ball before it).
    ballInOver: legal ? (s.legalBalls - 1) % BALLS_PER_OVER + 1 : prev.legalBalls % BALLS_PER_OVER,
    legal,
    battingTeam: s.battingTeam,
    bowlingTeam: s.bowlingTeam,
    batter: striker,
    nonStriker: prev.nonStriker,
    bowler,
    runsBat,
    extras: extraRuns,
    extraType,
    wicket: dismissed ? wicket : null,
    dismissed,
    overEnded,
    // The score AFTER this ball: this is what makes the scoreboard correct to the ball.
    runs: s.runs,
    wickets: s.wickets,
    legalBalls: s.legalBalls,
    target: s.target,
    inningsComplete: s.complete,
  };

  return { state: s, ball };
}

function swapStrike(s) {
  if (s.striker === null) return;
  [s.striker, s.nonStriker] = [s.nonStriker, s.striker];
}

// "12.3" = 12 complete overs and 3 legal balls.
export function oversString(legalBalls) {
  return `${Math.floor(legalBalls / BALLS_PER_OVER)}.${legalBalls % BALLS_PER_OVER}`;
}

// Runs per over, from legal balls only. 0 before the first legal ball.
export function runRate(runs, legalBalls) {
  if (legalBalls === 0) return 0;
  return Math.round((runs * BALLS_PER_OVER * 100) / legalBalls) / 100;
}

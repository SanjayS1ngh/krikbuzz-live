import { describe, expect, it } from 'vitest';
import { applyBall, newInnings, oversString, runRate } from '../src/cricket/engine.js';
import { chooseBowler, randomOutcome, seededRng } from '../src/cricket/outcomes.js';
import { battingOrder } from '../src/cricket/teams.js';

const order = battingOrder('MUM');
const BOWLER = 'Bala Murugan';

function start(extra = {}) {
  return newInnings({ innings: 1, battingTeam: 'MUM', bowlingTeam: 'CHE', oversPerInnings: 20, ...extra });
}

// Apply a list of deliveries; returns the final state and every ball record.
function play(state, deliveries) {
  const balls = [];
  for (const d of deliveries) {
    const r = applyBall(state, { bowler: BOWLER, ...d });
    state = r.state;
    balls.push(r.ball);
  }
  return { state, balls };
}

const dot = { runsBat: 0 };
const wide = { runsBat: 0, extraType: 'wide', extraRuns: 1 };
const noball = { runsBat: 0, extraType: 'noball', extraRuns: 1 };

describe('overs and run rate', () => {
  it('formats overs from legal balls', () => {
    expect(oversString(0)).toBe('0.0');
    expect(oversString(5)).toBe('0.5');
    expect(oversString(6)).toBe('1.0');
    expect(oversString(75)).toBe('12.3');
  });

  it('computes run rate per over, 0 before any legal ball', () => {
    expect(runRate(0, 0)).toBe(0);
    expect(runRate(10, 6)).toBe(10);
    expect(runRate(45, 27)).toBe(10); // 45 runs in 4.3 overs
    expect(runRate(100, 75)).toBe(8); // 100 in 12.3
  });
});

describe('applyBall: runs and legal balls', () => {
  it('adds runs off the bat and counts a legal ball', () => {
    const { state, balls } = play(start(), [{ runsBat: 4 }]);
    expect(state.runs).toBe(4);
    expect(state.legalBalls).toBe(1);
    expect(state.batters[order[0]]).toMatchObject({ runs: 4, balls: 1, fours: 1 });
    expect(balls[0]).toMatchObject({ over: 1, ballInOver: 1, legal: true, runs: 4 });
  });

  it('a wide adds a run but is not a legal ball or a ball faced', () => {
    const { state, balls } = play(start(), [wide]);
    expect(state.runs).toBe(1);
    expect(state.legalBalls).toBe(0);
    expect(state.batters[order[0]].balls).toBe(0);
    expect(balls[0].legal).toBe(false);
  });

  it('a no-ball adds the penalty and bat runs, is faced, but is not a legal ball', () => {
    const { state } = play(start(), [{ ...noball, runsBat: 4 }]);
    expect(state.runs).toBe(5);
    expect(state.legalBalls).toBe(0);
    expect(state.batters[order[0]]).toMatchObject({ runs: 4, balls: 1 });
  });

  it('an over needs six LEGAL balls, however many extras', () => {
    const { state, balls } = play(start(), [dot, wide, dot, noball, dot, dot, dot, dot]);
    expect(state.legalBalls).toBe(6);
    expect(oversString(state.legalBalls)).toBe('1.0');
    expect(balls.at(-1)).toMatchObject({ over: 1, ballInOver: 6, overEnded: true });
  });

  it('byes go to the team, not the batter or the bowler', () => {
    const { state } = play(start(), [{ runsBat: 0, extraType: 'bye', extraRuns: 2 }]);
    expect(state.runs).toBe(2);
    expect(state.batters[order[0]].runs).toBe(0);
    expect(state.bowlers[BOWLER].runs).toBe(0);
  });
});

describe('applyBall: strike and overs', () => {
  it('an odd number of runs swaps the batters', () => {
    const { state } = play(start(), [{ runsBat: 1 }]);
    expect(state.striker).toBe(order[1]);
    expect(state.nonStriker).toBe(order[0]);
  });

  it('batters swap ends at the end of an over, and the bowler is cleared', () => {
    const { state } = play(start(), [dot, dot, dot, dot, dot, dot]);
    expect(state.striker).toBe(order[1]);
    expect(state.bowler).toBe(null);
    expect(state.lastOverBowler).toBe(BOWLER);
  });

  it('the next ball after six legal balls is in over 2', () => {
    const { balls } = play(start(), [dot, dot, dot, dot, dot, dot, dot]);
    expect(balls.at(-1)).toMatchObject({ over: 2, ballInOver: 1 });
  });
});

describe('applyBall: wickets and the end of an innings', () => {
  it('a wicket brings in the next batter on strike', () => {
    const { state, balls } = play(start(), [{ runsBat: 0, wicket: 'bowled' }]);
    expect(state.wickets).toBe(1);
    expect(state.striker).toBe(order[2]);
    expect(state.batters[order[0]].out).toBe(true);
    expect(state.bowlers[BOWLER].wickets).toBe(1);
    expect(balls[0]).toMatchObject({ wicket: 'bowled', dismissed: order[0] });
  });

  it('ten wickets end the innings', () => {
    const out = Array(10).fill({ runsBat: 0, wicket: 'caught' });
    const { state } = play(start(), out);
    expect(state.wickets).toBe(10);
    expect(state.complete).toBe(true);
    expect(() => applyBall(state, { bowler: BOWLER, ...dot })).toThrow();
  });

  it('the innings ends when the overs run out', () => {
    const { state } = play(start({ oversPerInnings: 1 }), Array(6).fill(dot));
    expect(state.complete).toBe(true);
  });

  it('a chase ends as soon as the target is reached', () => {
    const { state, balls } = play(start({ target: 10 }), [{ runsBat: 6 }, { runsBat: 4 }]);
    expect(state.complete).toBe(true);
    expect(balls.at(-1).inningsComplete).toBe(true);
  });
});

describe('simulator helpers', () => {
  it('never picks the same bowler for two overs in a row', () => {
    let state = start();
    let previous = null;
    for (let over = 0; over < 20; over++) {
      const bowler = chooseBowler(state);
      expect(bowler).not.toBe(previous);
      previous = bowler;
      for (let b = 0; b < 6; b++) state = applyBall(state, { bowler, ...dot }).state;
    }
  });

  it('a seeded generator gives the same outcomes every time', () => {
    const a = seededRng(42);
    const b = seededRng(42);
    const runA = Array.from({ length: 20 }, () => randomOutcome(a));
    const runB = Array.from({ length: 20 }, () => randomOutcome(b));
    expect(runA).toEqual(runB);
  });
});

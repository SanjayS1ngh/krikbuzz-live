import { bowlers } from './teams.js';

// Random but realistic deliveries for the simulator. Weights roughly match a T20.
// rng is a function returning a number in [0, 1): Math.random in production,
// a seeded one in tests so results are repeatable.
const OUTCOMES = [
  { weight: 33, delivery: { runsBat: 0 } },
  { weight: 30, delivery: { runsBat: 1 } },
  { weight: 8, delivery: { runsBat: 2 } },
  { weight: 1, delivery: { runsBat: 3 } },
  { weight: 11, delivery: { runsBat: 4 } },
  { weight: 5, delivery: { runsBat: 6 } },
  { weight: 2, delivery: { runsBat: 0, wicket: 'bowled' } },
  { weight: 2, delivery: { runsBat: 0, wicket: 'caught' } },
  { weight: 1, delivery: { runsBat: 0, wicket: 'lbw' } },
  { weight: 0.5, delivery: { runsBat: 0, wicket: 'stumped' } },
  { weight: 3, delivery: { runsBat: 0, extraType: 'wide', extraRuns: 1 } },
  { weight: 1, delivery: { runsBat: 0, extraType: 'noball', extraRuns: 1 } },
  { weight: 1, delivery: { runsBat: 0, extraType: 'legbye', extraRuns: 1 } },
  { weight: 0.5, delivery: { runsBat: 0, extraType: 'bye', extraRuns: 1 } },
];
const TOTAL_WEIGHT = OUTCOMES.reduce((sum, o) => sum + o.weight, 0);

export function randomOutcome(rng) {
  let pick = rng() * TOTAL_WEIGHT;
  for (const o of OUTCOMES) {
    pick -= o.weight;
    if (pick < 0) return { extraType: null, extraRuns: 0, wicket: null, ...o.delivery };
  }
  return { extraType: null, extraRuns: 0, wicket: null, runsBat: 0 };
}

// Who bowls: the current over's bowler, or at the start of an over the next of
// the five bowlers in turn. Never the same bowler for two overs in a row, and
// 20 overs / 5 bowlers = 4 overs each, the T20 limit.
export function chooseBowler(state) {
  if (state.bowler) return state.bowler;
  const list = bowlers(state.bowlingTeam);
  const last = list.indexOf(state.lastOverBowler); // -1 at the start of an innings
  return list[(last + 1) % list.length];
}

// Small seeded random generator (mulberry32) for repeatable tests.
export function seededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

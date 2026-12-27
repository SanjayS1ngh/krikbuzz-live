import { applyBall, newInnings } from '../cricket/engine.js';
import { chooseBowler, randomOutcome } from '../cricket/outcomes.js';
import { replayInnings } from '../cricket/replay.js';
import { leaderboard } from '../db/predictions.js';
import { getMatch, inningsBalls, insertBall, lastBall, publicBall } from '../db/balls.js';
import { bus } from '../events.js';

// Drives one match forever: every intervalMs it invents a delivery, applies
// the cricket rules, saves the ball with the next seq, and announces it on the bus.
// When an innings ends the next one starts; after two innings a new game starts,
// so the demo match never stops and seq keeps rising.
export class Simulator {
  constructor({ matchId, intervalMs, oversPerInnings, rng = Math.random }) {
    this.matchId = matchId;
    this.intervalMs = intervalMs;
    this.oversPerInnings = oversPerInnings;
    this.rng = rng;
    this.timer = null;
    this.stale = false; // true after a failed save: the database may know more than we do
    this.queue = Promise.resolve(); // steps run one at a time, never overlapping
  }

  // Load where the match stands from the database (survives restarts).
  async init() {
    this.match = await getMatch(this.matchId);
    if (!this.match) throw new Error(`Match ${this.matchId} not found`);

    const last = await lastBall(this.matchId);
    this.seq = last ? last.seq : 0;
    this.lastRow = last;

    if (!last) {
      this.state = this.inningsAfter(null);
    } else if (last.innings_complete) {
      this.state = this.inningsAfter(last);
    } else {
      // Mid-innings: replay this innings' balls to rebuild batters, bowlers, strike.
      const rows = await inningsBalls(this.matchId, last.innings);
      this.state = replayInnings(rows, this.oversPerInnings);
    }
  }

  // The innings that follows `last` (or the very first one).
  inningsAfter(last) {
    const innings = last ? last.innings + 1 : 1;
    const { team_a: a, team_b: b } = this.match;
    if (innings % 2 === 0) {
      // Second innings of a game: the other side chases first innings + 1.
      return newInnings({
        innings,
        battingTeam: last.bowling_team,
        bowlingTeam: last.batting_team,
        target: last.total_runs + 1,
        oversPerInnings: this.oversPerInnings,
      });
    }
    // First innings of a new game: teams take turns to bat first.
    const game = (innings + 1) / 2;
    const [bat, bowl] = game % 2 === 1 ? [a, b] : [b, a];
    return newInnings({ innings, battingTeam: bat, bowlingTeam: bowl, oversPerInnings: this.oversPerInnings });
  }

  // Bowl one ball. `forced` (optional) fixes the outcome, e.g. { runsBat: 6 }.
  // Calls are queued so the timer and an admin request can't bowl at once.
  step(forced) {
    const run = this.queue.then(() => this.bowl(forced));
    this.queue = run.catch(() => {}); // a failed step must not block later ones
    return run;
  }

  async bowl(forced) {
    if (this.stale) {
      await this.init();
      this.stale = false;
    }
    if (this.state.complete) this.state = this.inningsAfter(this.lastRow);

    // A forced outcome replaces the random one completely (no mixing).
    const outcome = forced
      ? { runsBat: 0, extraType: null, extraRuns: 0, wicket: null, ...forced }
      : randomOutcome(this.rng);
    const delivery = { ...outcome, bowler: chooseBowler(this.state) };
    const { state, ball } = applyBall(this.state, delivery);

    // Save first; only move on once the ball is safely stored.
    // If saving fails we can't know whether the ball got in (the answer may have been
    // lost on the way), so the next ball first reads where the match really stands.
    let saved;
    try {
      saved = await insertBall(this.matchId, this.seq + 1, ball);
    } catch (err) {
      this.stale = true;
      throw err;
    }
    const { row, settled } = saved;
    this.seq = row.seq;
    this.state = state;
    this.lastRow = row;

    const message = publicBall(row);
    bus.emit('ball', message);
    // Not awaited: the leaderboard must never delay the next ball.
    if (settled > 0) this.announceLeaderboard().catch((err) => console.error('Leaderboard failed:', err.message));
    return message;
  }

  async announceLeaderboard() {
    bus.emit('broadcast', { type: 'leaderboard', matchId: this.matchId, leaderboard: await leaderboard(this.matchId) });
  }

  start() {
    if (this.timer) return;
    const tick = () => {
      this.step().catch((err) => console.error('Simulator step failed:', err.message));
    };
    tick(); // bowl at once, so taking over from another server leaves no long gap
    this.timer = setInterval(tick, this.intervalMs);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
  }
}

// The simulators running in THIS server instance (only on the leader).
export const simulators = new Map();

// Starts a match on the leader. Loading it takes a moment, and in that moment the lock can
// be lost and won by another: then this one must not bowl, or there would be two.
export async function startSimulator(options, isLeader = () => true) {
  const sim = new Simulator(options);
  await sim.init();
  if (!isLeader()) return null;
  simulators.set(options.matchId, sim);
  sim.start();
  console.log(`Simulator leader: ${options.matchId} match running from seq ${sim.seq}`);
  return sim;
}

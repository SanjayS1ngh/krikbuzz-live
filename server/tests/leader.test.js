import pg from 'pg';
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest';
import { closePool, query } from '../src/db/pool.js';
import { startLeaderElection } from '../src/sim/leader.js';
import { Simulator, simulators, startSimulator } from '../src/sim/simulator.js';

const LOCK = 990001;
let election;

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  await query('TRUNCATE balls CASCADE');
});
afterEach(async () => {
  await election?.stop();
  for (const sim of simulators.values()) sim.stop();
  simulators.clear();
  vi.restoreAllMocks();
});
afterAll(closePool);

// Cuts the connection that holds the lock, like a network failure would.
async function dropLeader() {
  const other = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await other.connect();
  await other.query("SELECT pg_terminate_backend(pid) FROM pg_locks WHERE locktype = 'advisory' AND objid = $1 AND database = (SELECT oid FROM pg_database WHERE datname = current_database())", [LOCK]);
  await other.end();
}

it('a simulator still starting when the lock is lost never bowls', async () => {
  // The first init() is slow: the lock is lost and won again before it is done.
  const realInit = Simulator.prototype.init;
  let finishFirst;
  let inits = 0;
  vi.spyOn(Simulator.prototype, 'init').mockImplementation(async function init() {
    if (++inits === 1) await new Promise((resolve) => { finishFirst = resolve; });
    return realInit.call(this);
  });
  const start = vi.spyOn(Simulator.prototype, 'start');
  election = startLeaderElection({
    lockId: LOCK,
    retryMs: 50,
    onElected: (isLeader) => startSimulator({ matchId: 'demo', intervalMs: 999999, oversPerInnings: 20 }, isLeader),
    onLost: () => { simulators.get('demo')?.stop(); simulators.delete('demo'); },
  });
  await expect.poll(() => inits).toBe(1);
  await dropLeader();
  await expect.poll(() => start.mock.calls.length).toBe(1); // the second one is running
  finishFirst();
  await new Promise((r) => setTimeout(r, 200));
  expect(start).toHaveBeenCalledTimes(1);
  expect(simulators.size).toBe(1);
});

it('an old start that fails late does not take the lock from the new one', async () => {
  let failFirst;
  let calls = 0;
  const lost = vi.fn();
  election = startLeaderElection({
    lockId: LOCK,
    retryMs: 50,
    onElected: () => (++calls === 1 ? new Promise((_, reject) => { failFirst = reject; }) : Promise.resolve()),
    onLost: lost,
  });
  await expect.poll(() => calls).toBe(1);
  await dropLeader();
  await expect.poll(() => calls).toBe(2);
  failFirst(new Error('too late'));
  await new Promise((r) => setTimeout(r, 300));
  expect(calls).toBe(2);
  expect(lost).toHaveBeenCalledTimes(1);
  const { rows } = await query("SELECT count(*)::int AS n FROM pg_locks WHERE locktype = 'advisory' AND objid = $1 AND granted AND database = (SELECT oid FROM pg_database WHERE datname = current_database())", [LOCK]);
  expect(rows[0].n).toBe(1);
});

it('a start that fails while the server is stopping does no harm', async () => {
  let fail;
  election = startLeaderElection({
    lockId: LOCK, retryMs: 50, onLost() {}, onElected: () => new Promise((_, reject) => { fail = reject; }),
  });
  await expect.poll(() => fail).toBeTruthy();
  await election.stop();
  fail(new Error('too late')); // released twice would be an unhandled error, which fails the run
  await new Promise((r) => setTimeout(r, 200));
  expect((await query('SELECT 1 AS ok')).rows[0].ok).toBe(1);
});

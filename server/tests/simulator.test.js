import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closePool, query } from '../src/db/pool.js';
import { Simulator } from '../src/sim/simulator.js';
import { seededRng } from '../src/cricket/outcomes.js';
import { bus } from '../src/events.js';

const dot = { runsBat: 0 };

function newSim(opts = {}) {
  return new Simulator({ matchId: 'demo', intervalMs: 999999, oversPerInnings: 20, rng: seededRng(7), ...opts });
}

async function bowl(sim, n, forced) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(await sim.step(forced));
  return out;
}

beforeEach(async () => {
  await query('TRUNCATE balls CASCADE');
});

afterAll(closePool);

describe('Simulator', () => {
  it('stores every ball with an increasing seq starting at 1', async () => {
    const sim = newSim();
    await sim.init();
    const balls = await bowl(sim, 10);
    expect(balls.map((b) => b.seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(balls.every((b) => b.type === 'ball')).toBe(true);
    const { rows } = await query('SELECT count(*)::int AS n FROM balls');
    expect(rows[0].n).toBe(10);
  });

  it('announces each ball on the bus', async () => {
    const sim = newSim();
    await sim.init();
    const heard = [];
    const listener = (b) => heard.push(b.seq);
    bus.on('ball', listener);
    await bowl(sim, 3);
    bus.off('ball', listener);
    expect(heard).toEqual([1, 2, 3]);
  });

  it('picks up where it left off after a restart', async () => {
    const first = newSim();
    await first.init();
    await bowl(first, 15);

    const second = newSim();
    await second.init();
    expect(second.seq).toBe(15);
    expect(second.state.runs).toBe(first.state.runs);
    expect(second.state.striker).toBe(first.state.striker);
    expect(second.state.legalBalls).toBe(first.state.legalBalls);

    const [next] = await bowl(second, 1);
    expect(next.seq).toBe(16);
  });

  it('recovers after a failed save, when the database is ahead of it', async () => {
    const sim = newSim();
    const other = newSim({ rng: seededRng(8) });
    await sim.init();
    await bowl(sim, 3);
    await other.init();
    await bowl(other, 1, { wicket: 'bowled' }); // ball 4 is stored, but sim doesn't know it

    await expect(sim.step(dot)).rejects.toThrow(); // seq 4 is taken
    const [next] = await bowl(sim, 1, dot);
    expect(next.seq).toBe(5);
    expect(next.score.wickets).toBe(other.state.wickets); // and it carries on from the real score
    expect(next.batter).toBe(other.state.striker);
  });

  it('starts the chase after the first innings with target = runs + 1', async () => {
    const sim = newSim({ oversPerInnings: 1 });
    await sim.init();
    await bowl(sim, 1, { runsBat: 4 });
    const firstInnings = await bowl(sim, 5, dot);
    expect(firstInnings.at(-1).inningsComplete).toBe(true);

    const [chase] = await bowl(sim, 1, dot);
    expect(chase.innings).toBe(2);
    expect(chase.inningsInGame).toBe(2);
    expect(chase.score.target).toBe(5);
    expect(chase.battingTeam).toBe('CHE');
  });

  it('loops into a new game with seq still rising', async () => {
    const sim = newSim({ oversPerInnings: 1 });
    await sim.init();
    const balls = await bowl(sim, 13, dot); // 6 + 6 legal balls, then game 2
    expect(balls.at(-1)).toMatchObject({ seq: 13, innings: 3, game: 2, inningsInGame: 1 });
  });
});

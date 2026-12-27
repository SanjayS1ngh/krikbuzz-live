import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { seededRng } from '../src/cricket/outcomes.js';
import { saveCommentary } from '../src/db/ai.js';
import { cleanUp } from '../src/db/cleanUp.js';
import { closePool, query } from '../src/db/pool.js';
import { Simulator } from '../src/sim/simulator.js';

let sim;
const seqs = async (table = 'balls') => (await query(`SELECT seq FROM ${table} ORDER BY seq`)).rows.map((r) => r.seq);
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
// One-over innings of dot balls: a game is 12 balls.
async function bowl(n) { for (let i = 0; i < n; i++) await sim.step({ runsBat: 0 }); }

beforeEach(async () => {
  await query('TRUNCATE balls CASCADE');
  sim = new Simulator({ matchId: 'demo', intervalMs: 999999, oversPerInnings: 1, rng: seededRng(1) });
  await sim.init();
});
afterAll(closePool);

describe('Clean-up', () => {
  it('removes the oldest balls and their commentary, in steps, and keeps the newest', async () => {
    await bowl(38); // the current game began at 37
    for (const seq of [1, 17, 18, 38]) await saveCommentary('demo', seq, 'line');
    expect(await cleanUp({ keep: 21, atOnce: 5 })).toBe(17);
    expect(await seqs()).toEqual(range(18, 38));
    expect(await seqs('commentary')).toEqual([18, 38]);
    expect(await cleanUp({ keep: 21, atOnce: 5 })).toBe(0); // nothing left to do
  });

  it('never cuts into the current game, even in its second innings', async () => {
    await bowl(12 + 8); // game 2 began at 13, and its second innings at 19
    await cleanUp({ keep: 1 });
    expect(await seqs()).toEqual(range(13, 20));
    const { body } = await request(createApp()).get('/api/matches/demo');
    expect(body.match).toMatchObject({ lastSeq: 20, gameStartSeq: 13 });
  });

  it('the match goes on with the next seq after a clean-up and a restart', async () => {
    await bowl(30);
    await cleanUp({ keep: 3 });
    const again = new Simulator({ matchId: 'demo', intervalMs: 999999, oversPerInnings: 1, rng: seededRng(2) });
    await again.init();
    expect((await again.step({ runsBat: 0 })).seq).toBe(31);
  });

  it('keeps everything when there are fewer balls, when it is switched off, or when there are none', async () => {
    expect(await cleanUp({ keep: 5 })).toBe(0);
    await bowl(15);
    expect(await cleanUp({ keep: 100 })).toBe(0);
    expect(await cleanUp({ keep: 0 })).toBe(0);
    expect(await seqs()).toEqual(range(1, 15));
  });
});

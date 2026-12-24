import { createServer } from 'node:http';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import WebSocket from 'ws';
import { createApp } from '../src/app.js';
import { signToken } from '../src/auth/tokens.js';
import { closePool, query } from '../src/db/pool.js';
import { createUser } from '../src/db/users.js';
import { Simulator } from '../src/sim/simulator.js';
import { attachHub } from '../src/ws/hub.js';

const app = createApp();
let sim;

beforeEach(async () => {
  await query('TRUNCATE balls, predictions, users RESTART IDENTITY CASCADE');
  sim = new Simulator({ matchId: 'demo', intervalMs: 999999, oversPerInnings: 20 });
  await sim.init();
});
afterAll(closePool);

async function fan(name) {
  const user = await createUser({ email: `${name}@example.com`, passwordHash: 'x', name });
  return { ...user, token: signToken(user) };
}
const predict = (user, body) => request(app).post('/api/matches/demo/predictions')
  .set('Authorization', `Bearer ${user.token}`).send({ innings: 1, over: 1, bucket: '0-5', ...body });
const mine = async (user) => (await request(app).get('/api/matches/demo/predictions')
  .set('Authorization', `Bearer ${user.token}`)).body;

// Bowls deliveries given as runs, e.g. bowl(4, 0, 1).
async function bowl(...runs) {
  for (const r of runs) await sim.step(typeof r === 'number' ? { runsBat: r } : r);
}

describe('Scoring', () => {
  it('gives 10, 3 and 0 points when the over ends, and ranks the fans', async () => {
    const [asha, ravi, meera] = [await fan('asha'), await fan('ravi'), await fan('meera')];
    await predict(asha, { bucket: '0-5' });
    await predict(ravi, { bucket: '6-10' });
    await predict(meera, { bucket: '11+' });
    await bowl(1, 0, 2, 0, 0);
    expect((await mine(asha)).predictions[0].status).toBe('pending'); // five balls: not over yet
    await bowl(1);

    expect(await mine(asha)).toMatchObject({
      predictions: [{ status: 'scored', overRuns: 4, points: 10 }],
      me: { rank: 1, points: 10, correct: 1 },
    });
    const { body } = await request(app).get('/api/matches/demo/leaderboard');
    expect(body.leaderboard.map((r) => [r.rank, r.name, r.points])).toEqual([[1, 'asha', 10], [2, 'ravi', 3], [3, 'meera', 0]]);
    expect(JSON.stringify(body)).not.toContain('@'); // no emails in public
  });

  it('counts extras in the runs of the over', async () => {
    const asha = await fan('asha');
    await predict(asha, { bucket: '6-10' });
    await bowl({ extraType: 'wide', extraRuns: 2 }, 4, 0, 0, 0, 0, 0);
    expect((await mine(asha)).predictions[0]).toMatchObject({ overRuns: 6, points: 10 });
  });

  it('adds up points over several overs', async () => {
    const asha = await fan('asha');
    await predict(asha, { bucket: '0-5' });
    await bowl(0, 0, 0, 0, 0, 0);
    await predict(asha, { over: 2, bucket: '0-5' });
    await bowl(6, 0, 0, 0, 0, 0);
    expect((await mine(asha)).me).toMatchObject({ points: 13, predictions: 2, correct: 1 });
  });

  it('does not count a guess for an over that was never bowled', async () => {
    const asha = await fan('asha');
    await bowl(...Array(7).fill({ wicket: 'bowled' })); // 7 down, in over 2
    await predict(asha, { over: 3 });
    await bowl({ wicket: 'bowled' }, { wicket: 'bowled' }, { wicket: 'bowled' }); // all out in over 2
    expect(await mine(asha)).toMatchObject({ predictions: [{ status: 'void', points: null }], me: { points: 0, predictions: 0 } });
    expect((await predict(asha, { innings: 2, over: 1 })).status).toBe(201);
  });
});

describe('Live leaderboard', () => {
  it('is pushed to connected fans when an over is scored', async () => {
    const asha = await fan('asha');
    const server = createServer(app);
    const hub = attachHub(server);
    await new Promise((r) => server.listen(0, r));
    const ws = new WebSocket(`ws://localhost:${server.address().port}/ws?matchId=demo&since=0`);
    const got = [];
    ws.on('message', (data) => got.push(JSON.parse(data)));
    await new Promise((r) => ws.on('open', r));
    await predict(asha);
    await bowl(0, 0, 0, 0, 0, 0);
    await expect.poll(() => got.filter((m) => m.type === 'leaderboard'), { timeout: 5000 })
      .toMatchObject([{ matchId: 'demo', leaderboard: [{ name: 'asha', points: 10 }] }]);
    ws.terminate();
    hub.close();
    await new Promise((r) => server.close(r));
  });
});

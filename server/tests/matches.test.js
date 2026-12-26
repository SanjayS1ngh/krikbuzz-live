import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { closePool, query } from '../src/db/pool.js';
import { createUser } from '../src/db/users.js';
import { hashPassword } from '../src/auth/password.js';
import { Simulator, simulators } from '../src/sim/simulator.js';
import { seededRng } from '../src/cricket/outcomes.js';

const app = createApp();
const dot = { runsBat: 0 };

function newSim(opts = {}) {
  return new Simulator({ matchId: 'demo', intervalMs: 999999, oversPerInnings: 20, rng: seededRng(7), ...opts });
}

async function bowl(sim, n, forced) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(await sim.step(forced));
  return out;
}

async function tokenFor(role) {
  const email = `${role}@example.com`;
  await createUser({ email, passwordHash: await hashPassword('password123'), name: role, role });
  const res = await request(app).post('/api/auth/login').send({ email, password: 'password123' });
  return res.body.token;
}

beforeEach(async () => {
  await query('TRUNCATE balls CASCADE');
  await query('TRUNCATE users RESTART IDENTITY CASCADE');
});

afterEach(() => {
  simulators.clear();
});

afterAll(async () => {
  await closePool();
});

describe('GET /api/matches', () => {
  it('lists the demo match', async () => {
    const res = await request(app).get('/api/matches');
    expect(res.status).toBe(200);
    expect(res.body.matches.map((m) => m.id)).toContain('demo');
  });

  it('shows the score and scorecard for a match', async () => {
    const sim = newSim();
    await sim.init();
    const balls = await bowl(sim, 8);
    const res = await request(app).get('/api/matches/demo');
    expect(res.status).toBe(200);
    expect(res.body.match).toMatchObject({ lastSeq: 8, oversPerInnings: 20, gameStartSeq: 1 });
    expect(res.body.scorecard.runs).toBe(balls.at(-1).score.runs);
    expect(res.body.scorecard.overs).toBe(balls.at(-1).score.overs);
  });

  it('gameStartSeq points at the first innings, also during the chase', async () => {
    const sim = newSim({ oversPerInnings: 1 });
    await sim.init();
    await bowl(sim, 14, dot); // game 1 is balls 1-12, game 2 starts at 13
    let res = await request(app).get('/api/matches/demo');
    expect(res.body.match.gameStartSeq).toBe(13);
    await bowl(sim, 6, dot); // now in game 2's chase
    res = await request(app).get('/api/matches/demo');
    expect(res.body.match.gameStartSeq).toBe(13);
  });

  it('404s an unknown match', async () => {
    expect((await request(app).get('/api/matches/nope')).status).toBe(404);
    expect((await request(app).get('/api/matches/nope/balls')).status).toBe(404);
  });
});

describe('GET /api/matches/:id/balls?since=', () => {
  beforeEach(async () => {
    const sim = newSim();
    await sim.init();
    await bowl(sim, 12);
  });

  it('returns every ball after since, in order', async () => {
    const res = await request(app).get('/api/matches/demo/balls?since=5');
    expect(res.status).toBe(200);
    expect(res.body.balls.map((b) => b.seq)).toEqual([6, 7, 8, 9, 10, 11, 12]);
  });

  it('returns all balls for since=0 and none when up to date', async () => {
    const all = await request(app).get('/api/matches/demo/balls?since=0');
    expect(all.body.balls).toHaveLength(12);
    const none = await request(app).get('/api/matches/demo/balls?since=12');
    expect(none.body.balls).toEqual([]);
  });

  it('rejects a bad since with 400', async () => {
    expect((await request(app).get('/api/matches/demo/balls?since=abc')).status).toBe(400);
    expect((await request(app).get('/api/matches/demo/balls?since=-1')).status).toBe(400);
    for (const bad of ['since=2147483648', 'since=1.5', 'limit=-5', 'limit=0', 'limit=1.5', 'limit=abc']) {
      expect((await request(app).get(`/api/matches/demo/balls?${bad}`)).status, bad).toBe(400);
    }
    expect((await request(app).get('/api/matches/demo/commentary?since=99999999999')).status).toBe(400);
    expect((await request(app).get('/api/matches/demo/balls?since=2147483647&limit=1')).status).toBe(200);
  });
});

describe('POST /api/matches/:id/simulate', () => {
  beforeEach(async () => {
    const sim = newSim();
    await sim.init();
    simulators.set('demo', sim);
  });

  it('lets the admin bowl a forced six', async () => {
    const token = await tokenFor('admin');
    const res = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${token}`)
      .send({ delivery: { runsBat: 6 } });
    expect(res.status).toBe(201);
    expect(res.body.ball).toMatchObject({ seq: 1, runsBat: 6, score: { runs: 6 } });
  });

  it('forbids a fan', async () => {
    const token = await tokenFor('fan');
    const res = await request(app).post('/api/matches/demo/simulate').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
  });

  it('rejects an impossible delivery with 400', async () => {
    const token = await tokenFor('admin');
    const res = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${token}`)
      .send({ delivery: { runsBat: 5 } });
    expect(res.status).toBe(400);
  });
});

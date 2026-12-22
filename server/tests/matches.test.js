import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { closePool, query } from '../src/db/pool.js';
import { createUser } from '../src/db/users.js';
import { hashPassword } from '../src/auth/password.js';
import { Simulator, simulators } from '../src/sim/simulator.js';
import { seededRng } from '../src/cricket/outcomes.js';
import { bus } from '../src/events.js';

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
  await query('TRUNCATE balls');
  await query('TRUNCATE users RESTART IDENTITY');
});

afterEach(() => {
  simulators.clear();
});

afterAll(async () => {
  await closePool();
});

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
    expect(res.body.match.lastSeq).toBe(8);
    expect(res.body.scorecard.runs).toBe(balls.at(-1).score.runs);
    expect(res.body.scorecard.overs).toBe(balls.at(-1).score.overs);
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

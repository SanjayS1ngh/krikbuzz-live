import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { signToken } from '../src/auth/tokens.js';
import { bucketFor, nextOver, pointsFor } from '../src/cricket/predictions.js';
import { closePool, getPool, query } from '../src/db/pool.js';
import { createUser } from '../src/db/users.js';
import { Simulator } from '../src/sim/simulator.js';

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

describe('Rules', () => {
  it.each([[0, '0-5'], [5, '0-5'], [6, '6-10'], [10, '6-10'], [11, '11+'], [36, '11+']])('%i runs is %s', (runs, bucket) => {
    expect(bucketFor(runs)).toBe(bucket);
  });

  it.each([
    ['0-5', 3, 10], ['0-5', 8, 3], ['0-5', 14, 0],
    ['6-10', 3, 3], ['6-10', 8, 10], ['6-10', 14, 3],
    ['11+', 3, 0], ['11+', 8, 3], ['11+', 14, 10],
  ])('guess %s, over of %i runs: %i points', (bucket, runs, points) => {
    expect(pointsFor(bucket, runs)).toBe(points);
  });

  it('opens the next over, or the next innings when this one is ending', () => {
    expect(nextOver(null, 20)).toEqual({ innings: 1, over: 1 });
    expect(nextOver({ innings: 1, over: 4, inningsComplete: false }, 20)).toEqual({ innings: 1, over: 5 });
    expect(nextOver({ innings: 1, over: 20, inningsComplete: false }, 20)).toEqual({ innings: 2, over: 1 });
    expect(nextOver({ innings: 2, over: 9, inningsComplete: true }, 20)).toEqual({ innings: 3, over: 1 });
  });
});

describe('POST /predictions', () => {
  it('saves a guess for the next over', async () => {
    const res = await predict(await fan('asha'));
    expect(res.status).toBe(201);
    expect(res.body.prediction).toMatchObject({ innings: 1, over: 1, bucket: '0-5', status: 'pending', points: null });
  });

  it('needs a login', async () => {
    const res = await request(app).post('/api/matches/demo/predictions').send({ innings: 1, over: 1, bucket: '0-5' });
    expect(res.status).toBe(401);
  });

  it.each([[{ bucket: '7-9' }], [{ bucket: undefined }], [{ over: 0 }], [{ over: '1' }], [{ innings: 1.5 }]])('rejects %j with 400', async (body) => {
    expect((await predict(await fan('asha'), body)).status).toBe(400);
  });

  it('answers 404 for an unknown match', async () => {
    const { token } = await fan('asha');
    const res = await request(app).post('/api/matches/nope/predictions').set('Authorization', `Bearer ${token}`).send({ innings: 1, over: 1, bucket: '0-5' });
    expect(res.status).toBe(404);
  });

  it('allows one guess per fan per over', async () => {
    const asha = await fan('asha');
    await predict(asha);
    const again = await predict(asha, { bucket: '11+' });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('duplicate');
    expect((await mine(asha)).predictions).toMatchObject([{ bucket: '0-5' }]);
  });

  it('saves only one guess when the same fan sends many at once', async () => {
    const asha = await fan('asha');
    const all = await Promise.all(['0-5', '6-10', '11+', '0-5'].map((bucket) => predict(asha, { bucket })));
    expect(all.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
  });

  it('locks an over on its first ball, even if that ball is a wide', async () => {
    const asha = await fan('asha');
    await bowl({ extraType: 'wide', extraRuns: 1 });
    const res = await predict(asha, { over: 1 });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ code: 'locked', open: { innings: 1, over: 2 } });
    expect((await predict(asha, { over: 2 })).status).toBe(201);
  });

  it('takes guesses only for the next over, not later ones', async () => {
    const res = await predict(await fan('asha'), { over: 2 });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('not-open');
  });

  it('refuses a guess that arrives while the first ball is being saved', async () => {
    const asha = await fan('asha');
    // Hold the match row exactly as insertBall does, with the ball not yet saved.
    const db = await getPool().connect();
    await db.query('BEGIN');
    await db.query("SELECT 1 FROM matches WHERE id = 'demo' FOR NO KEY UPDATE");
    let done = false;
    const guess = predict(asha).then((res) => { done = true; return res; });
    await new Promise((r) => setTimeout(r, 400));
    expect(done).toBe(false); // it waits for the ball
    await db.query(
      `INSERT INTO balls (match_id, seq, innings, over_number, ball_in_over, is_legal, batting_team, bowling_team,
         batter, non_striker, bowler, runs_bat, extras, total_runs, total_wickets, legal_balls, innings_complete)
       VALUES ('demo', 1, 1, 1, 1, true, 'MUM', 'CHE', 'a', 'b', 'c', 0, 0, 0, 0, 1, false)`,
    );
    await db.query('COMMIT');
    db.release();
    expect((await guess).body.code).toBe('locked');
  });
});

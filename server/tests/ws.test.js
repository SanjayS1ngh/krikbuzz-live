import { createServer } from 'node:http';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createApp } from '../src/app.js';
import { closePool, query } from '../src/db/pool.js';
import { insertBall } from '../src/db/balls.js';
import { applyBall, newInnings } from '../src/cricket/engine.js';
import { seededRng } from '../src/cricket/outcomes.js';
import { Simulator } from '../src/sim/simulator.js';
import { attachHub } from '../src/ws/hub.js';

let server;
let hub;
let sim;
let base;
let open = [];

beforeEach(async () => {
  await query('TRUNCATE balls CASCADE');
  server = createServer(createApp());
  hub = attachHub(server);
  await new Promise((r) => server.listen(0, r));
  base = `ws://localhost:${server.address().port}`;
  sim = new Simulator({ matchId: 'demo', intervalMs: 999999, oversPerInnings: 20, rng: seededRng(7) });
  await sim.init();
});

afterEach(async () => {
  for (const ws of open) ws.terminate();
  open = [];
  hub.close();
  await new Promise((r) => server.close(r));
});

afterAll(closePool);

// Connects a fan and records the seq of every ball it receives.
async function connect(params) {
  const ws = new WebSocket(`${base}/ws?${params}`);
  open.push(ws);
  const fan = { ws, balls: [], seqs: [] };
  ws.on('message', (data) => {
    const ball = JSON.parse(data);
    fan.balls.push(ball);
    fan.seqs.push(ball.seq);
  });
  await new Promise((resolve, reject) => {
    ws.on('open', resolve);
    ws.on('error', reject);
  });
  return fan;
}

async function bowl(n) {
  for (let i = 0; i < n; i++) await sim.step();
}

function range(from, to) {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

const until = (check) => expect.poll(check, { timeout: 8000, interval: 20 });

describe('WebSocket fan-out', () => {
  it('sends every ball to every connected fan', async () => {
    const fans = await Promise.all(Array.from({ length: 20 }, () => connect('matchId=demo&since=0')));
    await bowl(5);
    for (const fan of fans) await until(() => fan.seqs).toEqual([1, 2, 3, 4, 5]);
    expect(fans[0].balls[0]).toMatchObject({ type: 'ball', matchId: 'demo', seq: 1 });
  });
});

describe('Reconnect replay', () => {
  it('replays exactly the missed balls, in order, then goes live', async () => {
    await bowl(10);
    const fan = await connect('matchId=demo&since=6');
    await until(() => fan.seqs).toEqual([7, 8, 9, 10]);
    await bowl(2);
    await until(() => fan.seqs).toEqual(range(7, 12));
  });

  it('loses and repeats nothing when balls are bowled during the replay', async () => {
    await bowl(10);
    const bowling = bowl(15); // still running while the fans connect
    const fans = await Promise.all(Array.from({ length: 10 }, () => connect('matchId=demo&since=3')));
    await bowling;
    for (const fan of fans) await until(() => fan.seqs).toEqual(range(4, 25));
  });

  it('fills the gap if an announcement was missed', async () => {
    const fan = await connect('matchId=demo&since=0');
    await bowl(1);
    await until(() => fan.seqs).toEqual([1]);

    // Ball 2 is saved by "another server": stored, but never announced here.
    const innings = newInnings({ innings: 1, battingTeam: 'MUM', bowlingTeam: 'CHE', oversPerInnings: 20 });
    const { ball } = applyBall(innings, { bowler: 'Bala Murugan', runsBat: 0 });
    await insertBall('demo', 2, ball);
    sim.seq = 2;

    await bowl(1); // ball 3 is announced
    await until(() => fan.seqs).toEqual([1, 2, 3]);
  });

  it('a since from the future still gets new balls', async () => {
    await bowl(2);
    const fan = await connect('matchId=demo&since=9999');
    // A second fan's replay proves the server has finished reading for both.
    const marker = await connect('matchId=demo&since=0');
    await until(() => marker.seqs).toEqual([1, 2]);
    await bowl(1);
    await until(() => fan.seqs.at(-1)).toBe(3);
  });
});

describe('Bad connections', () => {
  it.each([
    ['matchId=nope', 404],
    ['since=1', 400],
    ['matchId=demo&since=abc', 400],
    ['matchId=demo&since=-1', 400],
  ])('rejects /ws?%s with %i', async (params, status) => {
    await expect(connect(params)).rejects.toThrow(String(status));
  });
});

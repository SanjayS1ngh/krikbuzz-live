import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { numbersMatch, startCommentary } from '../src/ai/commentary.js';
import { gameFacts } from '../src/ai/facts.js';
import { createApp } from '../src/app.js';
import { signToken } from '../src/auth/tokens.js';
import { config } from '../src/config.js';
import { seededRng } from '../src/cricket/outcomes.js';
import { closePool, query } from '../src/db/pool.js';
import { createUser } from '../src/db/users.js';
import { bus } from '../src/events.js';
import { Simulator } from '../src/sim/simulator.js';

const app = createApp();
const COMMENTARY = '/api/matches/demo/commentary';
let sim;
let token;
let stop;

function fakeAi(reply) {
  vi.stubEnv('GROQ_API_KEY', 'test-key');
  const ai = vi.fn(async () => (typeof reply === 'function' ? reply() : Response.json({ choices: [{ message: { content: reply } }] })));
  vi.stubGlobal('fetch', ai);
  return ai;
}
const sentTo = (ai) => JSON.parse(JSON.parse(ai.mock.calls[0][1].body).messages[1].content);
const ask = (question, auth = token) => request(app).post('/api/matches/demo/ask').set('Authorization', `Bearer ${auth}`).send({ question });
const lines = async () => (await request(app).get(COMMENTARY)).body.commentary;
async function bowl(outcomes) { for (const o of outcomes) await sim.step(o); }
const single = { runsBat: 1 };
const dot = {};

beforeEach(async () => {
  vi.stubEnv('GROQ_API_KEY', ''); // never the real AI in tests
  await query('TRUNCATE balls, commentary, questions, users RESTART IDENTITY CASCADE');
  sim = new Simulator({ matchId: 'demo', intervalMs: 999999, oversPerInnings: 20, rng: seededRng(3) });
  await sim.init();
  token = signToken(await createUser({ email: 'a@test.com', passwordHash: 'x', name: 'Asha' }));
});
afterEach(() => {
  stop?.();
  stop = null;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
afterAll(closePool);

describe('Commentary', () => {
  const start = (watching = true) => { stop = startCommentary({ watching: () => watching }); };

  it('without the AI, writes a correct plain line when the over ends, and pushes it', async () => {
    const pushed = [];
    const listen = (m) => { if (m.type === 'commentary') pushed.push(m); };
    bus.on('broadcast', listen);
    start();
    await bowl([{ runsBat: 4 }, single, dot, { wicket: 'bowled' }, dot]);
    expect(await lines()).toEqual([]);
    await bowl([{ extraType: 'wide', extraRuns: 1 }, dot]);
    await expect.poll(lines).toHaveLength(1);
    const [line] = await lines();
    expect(line).toMatchObject({ innings: 1, over: 1, by: 'template' });
    expect(line.text).toMatch(/^6 runs and 1 wicket from .+'s over\. Mumbai Mavericks are 6\/1\.$/);
    expect(pushed).toEqual([{ type: 'commentary', matchId: 'demo', commentary: line }]);
    bus.off('broadcast', listen);
  });

  it('uses the AI once per gap', async () => {
    const ai = fakeAi('Tidy over, just 6 from it.');
    start();
    await bowl(Array(12).fill(single));
    await expect.poll(lines).toHaveLength(2);
    expect((await lines()).map((l) => l.by).sort()).toEqual(['ai', 'template']);
    expect(ai).toHaveBeenCalledTimes(1);
    expect(sentTo(ai)).toMatchObject({ over: 1, runsInOver: 6, wicketsInOver: 0 });
  });

  it('does not ask the AI when nobody is watching', async () => {
    const ai = fakeAi('Hello');
    start(false);
    await bowl(Array(6).fill(single));
    await expect.poll(lines).toHaveLength(1);
    expect(ai).not.toHaveBeenCalled();
  });

  it.each([
    ['invents a number', 'He has 99 now!'],
    ['is down', () => new Response('', { status: 429 })],
  ])('falls back to the plain line when the AI %s', async (_, reply) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fakeAi(reply);
    start();
    await bowl(Array(6).fill(single));
    await expect.poll(lines).toHaveLength(1);
    expect((await lines())[0].by).toBe('template');
  });

  it('numbersMatch compares whole numbers', () => {
    expect(numbersMatch('12 off the over', { runs: 12 })).toBe(true);
    expect(numbersMatch('1 off the over', { runs: 12 })).toBe(false);
  });
});

describe('Ask the match', () => {
  it('answers from the facts our engine worked out', async () => {
    await bowl([{ runsBat: 6 }, { runsBat: 4 }, { wicket: 'caught' }]);
    const ai = fakeAi('Mumbai are 10/1.');
    const res = await ask('What is the score?');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ answer: 'Mumbai are 10/1.', seq: 3 });
    const { facts, question } = sentTo(ai);
    expect(question).toBe('What is the score?');
    expect(facts.now.score).toBe('Mumbai Mavericks 10/1 after 0.3 overs');
    expect(facts.innings[0].batters[0]).toMatchObject({ name: 'Arjun Mehta', runs: 10, balls: 3, status: 'out' });
    const { rows } = await query('SELECT question, answer FROM questions');
    expect(rows).toEqual([{ question: 'What is the score?', answer: 'Mumbai are 10/1.' }]);
  });

  it('knows both innings during a chase', async () => {
    while (!sim.state.complete) await sim.step({ wicket: 'bowled' });
    await sim.step({ runsBat: 0 });
    const { facts } = await gameFacts('demo');
    expect(facts.innings).toHaveLength(2);
    expect(facts.innings[0].wickets).toHaveLength(10);
    expect(facts.now.chase).toBe('Need 1 run from 119 balls (0.05 an over)');
  });

  it('needs a login, a question and a started match', async () => {
    fakeAi('x');
    expect((await request(app).post('/api/matches/demo/ask').send({ question: 'hi' })).status).toBe(401);
    expect((await ask('  ')).status).toBe(400);
    expect((await ask('x'.repeat(201))).status).toBe(400);
    expect((await ask('Score?')).status).toBe(409);
  });

  it('answers 503 without a key or when the AI fails', async () => {
    await sim.step(single);
    expect((await ask('Score?')).status).toBe(503);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fakeAi(() => { throw new Error('offline'); });
    expect((await ask('Score?')).body.code).toBe('ai-unavailable');
  });

  it('limits each fan, even when all are sent at once', async () => {
    await sim.step(single);
    const ai = fakeAi('ok');
    const all = await Promise.all(Array.from({ length: 9 }, () => ask('Score?')));
    expect(all.filter((r) => r.status === 200)).toHaveLength(config.askLimit);
    expect(all.filter((r) => r.status === 429)).toHaveLength(9 - config.askLimit);
    expect(ai).toHaveBeenCalledTimes(config.askLimit);
  });
});

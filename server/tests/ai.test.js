import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { wrongClaim } from '../src/ai/claims.js';
import { ballFacts, startCommentary } from '../src/ai/commentary.js';
import { gameFacts } from '../src/ai/facts.js';
import { inventedNumbers } from '../src/ai/numbers.js';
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
  const reply = (lines) => JSON.stringify({ lines });
  const by = async () => (await lines()).map((l) => l.by);

  it('has a plain line for every ball, even without the AI', async () => {
    await bowl([{ runsBat: 4 }, { extraType: 'wide', extraRuns: 1 }, { wicket: 'bowled' }]);
    const all = await lines();
    expect(all.map((l) => l.seq)).toEqual([1, 2, 3]);
    expect(all[0]).toMatchObject({ by: 'template', text: expect.stringMatching(/ to Arjun Mehta: FOUR\. Mumbai Mavericks 4\/0\.$/) });
    expect((await request(app).get(`${COMMENTARY}?since=2`)).body.commentary).toHaveLength(1);
    expect((await request(app).get(`${COMMENTARY}?since=x`)).status).toBe(400);
  });

  it('stores and pushes the AI line, after the ball itself', async () => {
    const seen = [];
    const onBall = (b) => seen.push(b);
    const onPush = (m) => seen.push(m);
    bus.on('ball', onBall);
    bus.on('broadcast', onPush);
    const ai = fakeAi(reply([{ seq: 1, text: 'Four! What a way to start.' }]));
    start();
    await bowl([{ runsBat: 4 }]);
    await expect.poll(by).toEqual(['ai']);
    await expect.poll(() => seen.map((m) => m.type)).toEqual(['ball', 'commentary']);
    expect(seen[1].lines).toEqual([{ seq: 1, text: 'Four! What a way to start.', by: 'ai' }]);
    expect(sentTo(ai).balls).toEqual([expect.objectContaining({ seq: 1, batter: 'Arjun Mehta', event: expect.stringMatching(/^Arjun Mehta hits .+ for FOUR$/) })]);
    bus.off('ball', onBall);
    bus.off('broadcast', onPush);
  });

  it('the next request covers every ball bowled since the last one', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const ai = fakeAi(reply([{ seq: 1, text: 'One run.' }]));
    start();
    await bowl([single]);
    await expect.poll(by).toEqual(['ai']);
    await bowl([single, single]);
    expect(ai).toHaveBeenCalledTimes(1);
    now.mockReturnValue(1_000_000 + config.commentaryGapMs);
    await bowl([single]);
    await expect.poll(() => ai.mock.calls.length).toBe(2);
    expect(JSON.parse(JSON.parse(ai.mock.calls[1][1].body).messages[1].content).balls.map((b) => b.seq)).toEqual([2, 3, 4]);
  });

  it('a stuck AI never holds up the balls', async () => {
    fakeAi(() => new Promise(() => {}));
    start();
    await bowl(Array(6).fill(single));
    expect(await by()).toEqual(Array(6).fill('template'));
  });

  it('drops lines with invented numbers, unknown balls or no text, and keeps the good one', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(0);
    const ai = fakeAi(reply([
      { seq: 1, text: 'He moves to 99!' }, { seq: 2, text: ' ' }, { seq: 3, text: 'Another single.' }, { seq: 50, text: 'What?' },
    ]));
    start(true);
    vi.stubEnv('GROQ_API_KEY', '');
    await bowl([single, single]);
    vi.stubEnv('GROQ_API_KEY', 'test-key');
    await bowl([single]);
    await expect.poll(by).toEqual(['template', 'template', 'ai']);
    expect(ai).toHaveBeenCalledTimes(1);
    now.mockRestore();
  });

  it('does not ask the AI when nobody is watching', async () => {
    const ai = fakeAi(reply([]));
    start(false);
    await bowl([single, single]);
    expect(ai).not.toHaveBeenCalled();
  });

  it('gives a failing AI a rest', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const ai = fakeAi(() => new Response('', { status: 429 }));
    start();
    await bowl([single]);
    await expect.poll(() => console.error.mock.calls.length).toBe(1);
    now.mockReturnValue(1_000_000 + config.commentaryGapMs);
    await bowl([single]);
    expect(ai).toHaveBeenCalledTimes(1);
  });
});

describe('Commentary check', () => {
  // Real lines from the live site, 25 Dec, and what each ball really was.
  const ball = (over) => ({
    seq: 1, battingTeam: 'MUM', batter: 'Nikhil Joshi', bowler: 'Senthil Raj', runsBat: 0, extras: 0, extraType: null,
    wicket: null, inningsComplete: false, score: { runs: 96, wickets: 6, overs: '12.3', target: null }, ...over,
  });
  const check = (text, over) => wrongClaim(text, ball(over), ballFacts(ball(over)));

  it.each([
    ['Senthil Raj hits a four from Nikhil Joshi, Mumbai Mavericks 96/6.', { runsBat: 4 }, 'the bowler is batting'],
    ['Nikhil hits a FOUR, Mumbai finishes 96/6.', { runsBat: 4 }, 'the innings is not over'],
    ['Nikhil Joshi scoops it for 2 runs.', { runsBat: 2 }, 'scoops'],
    ['Senthil bowls a quick ball.', {}, 'quick'],
    ['Nikhil Joshi bowls a tight one.', {}, 'the batter is bowling'],
    ['Nikhil smashes a six!', { runsBat: 4 }, 'not a six'],
    ['Four more for Joshi!', { runsBat: 1 }, 'not a four'],
    ['Joshi is out!', {}, 'not a wicket'],
    ['Raj delivers again, Joshi still zero.', {}, 'zero'],
    ['Joshi powers a four, the fielders are left in the dust.', { runsBat: 4 }, 'fielders'],
    ['Joshi moves to 50.', { runsBat: 1 }, 'number 50'],
  ])('drops "%s"', (text, over, reason) => expect(check(text, over)).toBe(reason));

  it.each([
    ['Joshi goes big! Six runs in one blow.', { runsBat: 6 }],
    ['Nikhil Joshi hits Senthil Raj for FOUR, what a strike!', { runsBat: 4 }],
    ['Raj keeps Joshi quiet, nothing from that one.', {}],
    ['Gone! Raj gets his man, and Mumbai Mavericks are 96/6.', { wicket: 'bowled', dismissed: 'Nikhil Joshi' }],
    ['Raj strikes! Joshi has to walk.', { wicket: 'lbw', dismissed: 'Nikhil Joshi' }],
    ['Joshi is out, bowled by Senthil Raj!', { wicket: 'bowled', dismissed: 'Nikhil Joshi' }],
    ['A single for Joshi keeps things ticking.', { runsBat: 1 }],
    ['A stray one from Raj, and that is a free extra.', { extraType: 'wide', extras: 1 }],
  ])('keeps "%s"', (text, over) => expect(check(text, over)).toBeNull());
});

describe('Number guard', () => {
  it.each([
    ['12 off the over', { runs: 12 }, []],
    ['1 off the over', { runs: 12 }, [1]],
    ['run rate 6', { rate: '6.00' }, []],
    ['स्कोर १२', { runs: 12 }, []],
    ['1,000 runs', { runs: 10 }, [1000]],
    ['no numbers here', {}, []],
  ])('"%s" with %j', (text, facts, invented) => expect(inventedNumbers(text, facts)).toEqual(invented));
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

  it('names the top scorer in the facts, and everyone in a tie', async () => {
    await bowl([{ runsBat: 4 }, single, { runsBat: 4 }, single]); // Arjun 4+1, Rohan 4+1
    const { facts } = await gameFacts('demo');
    expect(facts.innings[0].topScorers).toEqual({ figure: 5, names: ['Arjun Mehta', 'Rohan Kulkarni'] });
    expect(facts.innings[0].mostWickets).toEqual({ figure: 0, names: [] });
  });

  it('never passes on an invented number: asks once more, then says it cannot answer', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await bowl([single]);
    const ai = fakeAi('He has 7341 career runs.');
    const res = await ask('How many career runs?');
    expect(res.status).toBe(200);
    expect(res.body.answer).toBe("I can't answer that from the match data I have.");
    expect(ai).toHaveBeenCalledTimes(2);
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

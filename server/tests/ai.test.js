import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { ballFacts, wrongClaim } from '../src/ai/claims.js';
import { startCommentary } from '../src/ai/commentary.js';
import { gameFacts } from '../src/ai/facts.js';
import { inventedNumbers } from '../src/ai/numbers.js';
import { goodPhrase } from '../src/ai/phrases.js';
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
  await query('TRUNCATE balls, commentary, phrases, summaries, questions, users RESTART IDENTITY CASCADE');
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
  const by = async () => (await lines()).map((l) => l.by);
  const phrase = (kind, body) => query('INSERT INTO phrases (kind, body) VALUES ($1, $2)', [kind, body]);

  it('has a plain line for every ball, even without the AI', async () => {
    await bowl([{ runsBat: 4 }, { extraType: 'wide', extraRuns: 1 }, { wicket: 'bowled' }]);
    const all = await lines();
    expect(all.map((l) => l.seq)).toEqual([1, 2, 3]);
    expect(all[0]).toMatchObject({ by: 'template', text: expect.stringMatching(/ to Arjun Mehta: FOUR\. Mumbai Mavericks 4\/0\.$/) });
    expect((await request(app).get(`${COMMENTARY}?since=2`)).body.commentary).toHaveLength(1);
    expect((await request(app).get(`${COMMENTARY}?since=x`)).status).toBe(400);
  });

  it('fills in a saved line for every ball, after the ball itself, without asking the AI', async () => {
    const seen = [];
    const listen = (m) => seen.push(m);
    bus.on('ball', listen);
    bus.on('broadcast', listen);
    await phrase('four', '{batter} finds four against {bowler}!');
    start(false); // also when nobody is watching
    await bowl([{ runsBat: 4 }]);
    await expect.poll(by).toEqual(['ai']);
    await expect.poll(() => seen.map((m) => m.type)).toEqual(['ball', 'commentary']);
    expect(seen[1].lines).toEqual([{ seq: 1, by: 'ai', text: `Arjun Mehta finds four against ${seen[0].bowler}!` }]);
    bus.off('ball', listen);
    bus.off('broadcast', listen);
  });

  it('does not repeat a line straight away', async () => {
    await phrase('one', '{batter} takes a single.');
    await phrase('one', 'A run for {batter}.');
    start();
    await bowl(Array(6).fill(single));
    await expect.poll(by).toEqual(Array(6).fill('ai'));
    const kinds = (await lines()).map((l) => l.text.startsWith('A run'));
    kinds.slice(1).forEach((k, n) => expect(k).not.toBe(kinds[n]));
  });

  it('fills the bank from the AI, keeping only lines that pass the check', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const ai = fakeAi(JSON.stringify({ lines: ['{bowler} keeps {batter} quiet.', '{bowler} hits it!', 'No names here.', '{batter} waits again.'] }));
    start();
    await bowl([{ runsBat: 0 }]);
    await expect.poll(async () => (await query('SELECT kind, body FROM phrases')).rows).toEqual([{ kind: 'dot', body: '{bowler} keeps {batter} quiet.' }]);
    expect(sentTo(ai)).toEqual({ event: '{bowler} bowls to {batter}, no run', count: 15 });
    await bowl([{ runsBat: 0 }]);
    await expect.poll(by).toEqual(['template', 'ai']);
    expect(ai).toHaveBeenCalledTimes(1); // one request per gap
  });

  it('writes a fresh line for a wicket, once per gap', async () => {
    await phrase('bowled', '{batter} is gone!');
    const ai = fakeAi('Gone! What a moment for the bowling side.');
    start();
    await bowl([{ wicket: 'bowled' }, { wicket: 'bowled' }]);
    await expect.poll(by).toEqual(['ai', 'ai']);
    expect((await lines()).map((l) => l.text)).toEqual(['Gone! What a moment for the bowling side.', 'Vikram Shetty is gone!']);
    const fresh = ai.mock.calls.filter((c) => JSON.parse(JSON.parse(c[1].body).messages[1].content).score);
    expect(fresh).toHaveLength(1);
  });

  it.each([
    ['is over its limit', () => new Response('', { status: 429 })],
    ['makes something up', 'Out for 99!'],
  ])('uses the saved line when the AI %s', async (_, answer) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await phrase('bowled', '{batter} is gone!');
    fakeAi(answer);
    start();
    await bowl([{ wicket: 'bowled' }]);
    await expect.poll(async () => (await lines())[0].text).toBe('Arjun Mehta is gone!');
  });

  it('a stuck AI never holds up the balls', async () => {
    fakeAi(() => new Promise(() => {}));
    start();
    await bowl([{ wicket: 'bowled' }, single, single]);
    expect(await by()).toEqual(['template', 'template', 'template']);
  });
});

describe('Saved lines', () => {
  it.each([
    ['six', '{batter} goes big, six runs!'], ['two', 'Two for {batter}, nicely done.'], ['dot', '{bowler} gives {batter} nothing.'],
    ['caught', '{bowler} has {batter} caught!'], ['wide', 'A gift from {bowler}, that is a wide.'], ['one', 'One run for {batter}.'],
  ])('keeps for %s: "%s"', (kind, text) => expect(goodPhrase(text, kind)).toBe(true));
  it.each([
    ['one', 'Two for {batter}.'], ['dot', '{batter} blocks it.'], ['four', '{batter} hits another four.'], ['four', 'Four for {fielder}.'],
    ['six', '{bowler} hits a six.'], ['dot', '{batter} is out!'], ['one', '{batter} takes 1.'], ['caught', '{batter} hits it in the air.'],
  ])('refuses for %s: "%s"', (kind, text) => expect(goodPhrase(text, kind)).toBe(false));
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
    ['overs of 10, 12 and 35', { runsPerOver: [10, 12, 35] }, []], // a list must not read as one number
    ['1012 runs', { runsPerOver: [10, 12] }, [1012]],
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

  it('tries the second model when the first is over its limit', async () => {
    await sim.step(single);
    let calls = 0;
    const ai = fakeAi(() => (calls++ === 0 ? new Response('', { status: 429 }) : Response.json({ choices: [{ message: { content: 'Fine.' } }] })));
    expect((await ask('Score?')).body.answer).toBe('Fine.');
    expect(ai.mock.calls.map((c) => JSON.parse(c[1].body).model)).toEqual(config.askModels);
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

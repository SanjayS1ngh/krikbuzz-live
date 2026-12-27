import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { checkedSummary, inningsStory, startSummaries } from '../src/ai/summary.js';
import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { seededRng } from '../src/cricket/outcomes.js';
import { inningsBalls } from '../src/db/balls.js';
import { closePool, query } from '../src/db/pool.js';
import { bus } from '../src/events.js';
import { Simulator } from '../src/sim/simulator.js';

const app = createApp();
const get = async () => (await request(app).get('/api/matches/demo/summaries')).body.summaries;
let sim;
let stop;

function fakeAi(reply) {
  vi.stubEnv('GROQ_API_KEY', 'test-key');
  const ai = vi.fn(async () => (typeof reply === 'function' ? reply() : Response.json({ choices: [{ message: { content: JSON.stringify(reply) } }] })));
  vi.stubGlobal('fetch', ai);
  return ai;
}
async function playInnings(seed = 5) {
  sim = new Simulator({ matchId: 'demo', intervalMs: 999999, oversPerInnings: 20, rng: seededRng(seed) });
  await sim.init();
  do await sim.step(); while (!sim.state.complete);
}

beforeEach(async () => {
  vi.stubEnv('GROQ_API_KEY', '');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await query('TRUNCATE balls, summaries RESTART IDENTITY CASCADE');
});
afterEach(() => {
  stop?.();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
afterAll(closePool);

describe('Innings summary', () => {
  it('without the AI, tells the facts of the innings and pushes them', async () => {
    const pushed = [];
    const listen = (m) => { if (m.type === 'summary') pushed.push(m); };
    bus.on('broadcast', listen);
    stop = startSummaries({ watching: () => true });
    await playInnings();
    await expect.poll(get).toHaveLength(1);
    const [s] = await get();
    const { runs, wickets } = sim.state;
    expect(s).toMatchObject({ innings: 1, by: 'template', highlights: [expect.any(String), expect.any(String), expect.any(String)] });
    expect(s.text).toContain(`Mumbai Mavericks made ${runs}/${wickets}`);
    expect(s.text).toContain(`Chennai Chargers need ${runs + 1} to win.`);
    expect(pushed).toEqual([{ type: 'summary', matchId: 'demo', summary: s }]);
    bus.off('broadcast', listen);
  });

  it('uses the AI when every highlight matches its fact', async () => {
    await playInnings();
    const { facts } = inningsStory(await inningsBalls('demo', 1));
    await query('TRUNCATE balls CASCADE');
    const ai = fakeAi({ summary: 'A lively innings.', highlights: [1, 2, 3].map((fact) => ({ fact, text: `${facts[fact - 1]}!` })) });
    stop = startSummaries({ watching: () => true });
    await playInnings();
    await expect.poll(get).toHaveLength(1);
    expect((await get())[0]).toMatchObject({ by: 'ai', text: 'A lively innings.' });
    expect(ai).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['is down', () => new Response('', { status: 429 })],
    ['invents every number', { summary: 'He made 9999.', highlights: [1, 2, 3].map((fact) => ({ fact, text: `He made ${fact}999.` })) }],
  ])('falls back to the facts when the AI %s', async (_, reply) => {
    fakeAi(reply);
    stop = startSummaries({ watching: () => true });
    await playInnings();
    await expect.poll(get).toHaveLength(1);
    expect((await get())[0].by).toBe('template');
  });

  it('uses the backup model when the first is over its limit, and asks once per gap', async () => {
    await playInnings();
    const { facts } = inningsStory(await inningsBalls('demo', 1));
    await query('TRUNCATE balls CASCADE');
    let calls = 0;
    const good = { summary: 'A lively innings.', highlights: [1, 2, 3].map((fact) => ({ fact, text: `${facts[fact - 1]}!` })) };
    const ai = fakeAi(() => (calls++ === 0 ? new Response('', { status: 429 }) : Response.json({ choices: [{ message: { content: JSON.stringify(good) } }] })));
    stop = startSummaries({ watching: () => true });
    await playInnings();
    await expect.poll(get).toHaveLength(1);
    expect((await get())[0].by).toBe('ai');
    expect(ai.mock.calls.map((c) => JSON.parse(c[1].body).model)).toEqual(config.summaryModels);
    await playInnings(9);
    await expect.poll(get).toHaveLength(2);
    expect((await get())[0].by).toBe('template');
    expect(ai).toHaveBeenCalledTimes(2);
  });

  it('names the winner after the chase', async () => {
    await playInnings();
    await playInnings(9);
    const { result, winner } = inningsStory(await inningsBalls('demo', 2));
    expect(result).toMatch(/won by|tied/i);
    if (winner) expect(result).toContain(`${winner} won by`);
  });
});

describe('Checking the AI summary', () => {
  const story = {
    result: 'Mumbai Mavericks made 160/5 in 19.2 overs. Mumbai Mavericks won by 5 wickets',
    facts: ['Arjun Mehta top-scored with 61 off 40 balls', 'Senthil Raj was the best bowler, with 3 wickets for 25 runs', 'Over 17 was the biggest, with 17 runs off Bala Murugan'],
    winner: 'Mumbai Mavericks',
  };
  const good = [{ fact: 1, text: 'Mehta led the way with 61 off 40.' }, { fact: 2, text: 'Raj took 3 wickets for 25.' }, { fact: 3, text: 'Over 17 brought 17 runs.' }];
  const check = (summary, highlights = good) => checkedSummary({ summary, highlights }, story);

  it('keeps a true one as the AI wrote it', () => {
    expect(check('Mumbai won by 5 wickets, led by Mehta with 61.')).toEqual({
      by: 'ai', text: 'Mumbai won by 5 wickets, led by Mehta with 61.', highlights: good.map((h) => h.text),
    });
  });
  it.each([
    ['another player for a true number', { fact: 1, text: 'Senthil Raj made 61 off 40.' }],
    ['a number from another fact', { fact: 1, text: 'Mehta hit 25 off 40.' }],
    ['the wrong winner', { fact: 1, text: 'Mehta made 61 as Chennai won.' }],
  ])('replaces only the highlight with %s by its fact', (_, bad) => {
    expect(check('Fine.', [bad, good[1], good[2]]).highlights).toEqual([`${story.facts[0]}.`, good[1].text, good[2].text]);
  });
  it.each([ // Mumbai won
    'Mumbai fell short as Chennai won.', 'Mumbai Mavericks lost the match.', 'Mumbai were beaten by 5 wickets.', 'A victory for Chennai Chargers.',
    'A narrow defeat for Mumbai.', 'Chennai beat Mumbai.', 'Mumbai failed to win.', 'Chennai needed 160 to win and won.', 'Mumbai won, then Chennai won.',
  ])('knows that "%s" is wrong', (line) => expect(check(line).text).toBe(`${story.result}.`));
  it.each([
    'Mumbai won by 5 wickets.', 'Chennai lost by 5 wickets.', 'Mumbai Mavericks beat Chennai Chargers.', 'Chennai fell short as Mumbai won.', 'Mumbai won as Chennai fell short.',
    'A victory for Mumbai, a defeat for Chennai.', 'Mumbai defeated Chennai.', 'Chennai were defeated by Mumbai.',
  ])('and that "%s" is right', (line) => expect(check(line).text).toBe(line));
  it('allows no winner or missed target before the chase', () => {
    const first = { result: 'Mumbai Mavericks made 152/6 in 20.0 overs. Chennai Chargers need 153 to win', facts: story.facts, winner: null };
    const summaryOf = (summary) => checkedSummary({ summary, highlights: good }, first).text;
    // A real line from the live site, 27 Dec.
    expect(summaryOf('Mumbai Mavericks finished with 152/6 in 20 overs, falling short of the target. Chennai Chargers now chase 153.')).toBe(`${first.result}.`);
    expect(summaryOf('Mumbai won with 152.')).toBe(`${first.result}.`);
    const fine = 'Mumbai Mavericks posted 152/6 in 20 overs. Chennai Chargers need 153 to win.';
    expect(summaryOf(fine)).toBe(fine);
  });
  it('replaces a wrong summary by the result', () => expect(check('Chennai won a close one.').text).toBe(`${story.result}.`));
  it('fills up to three when a highlight is missing, repeated or about nothing', () => {
    for (const third of [[], [good[1]], [{ fact: 9, text: 'Great.' }]]) {
      expect(check('Fine.', [good[0], good[1], ...third]).highlights).toEqual([good[0].text, good[1].text, `${story.facts[2]}.`]);
    }
  });
  it('gives up when hardly anything is right', () => {
    expect(check('Fine.', [{ fact: 1, text: 'He made 999.' }, { fact: 2, text: 'He took 9.' }, good[2]])).toBeNull();
  });
});

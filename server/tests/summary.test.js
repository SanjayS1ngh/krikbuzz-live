import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { inningsStory, startSummaries, summaryProblem } from '../src/ai/summary.js';
import { createApp } from '../src/app.js';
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
    ['invents a number', { summary: 'He made 9999.', highlights: [{ fact: 1, text: 'a' }, { fact: 2, text: 'b' }, { fact: 3, text: 'c' }] }],
  ])('falls back to the facts when the AI %s', async (_, reply) => {
    fakeAi(reply);
    stop = startSummaries({ watching: () => true });
    await playInnings();
    await expect.poll(get).toHaveLength(1);
    expect((await get())[0].by).toBe('template');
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
  const check = (summary, highlights = good) => summaryProblem({ summary, highlights }, story);

  it('accepts a true one', () => expect(check('Mumbai won by 5 wickets, led by Mehta with 61.')).toBeNull());
  it.each([
    ['another player for a true number', 'Fine.', [{ fact: 1, text: 'Senthil Raj made 61 off 40.' }, good[1], good[2]]],
    ['a number from another fact', 'Fine.', [{ fact: 1, text: 'Mehta hit 25 off 40.' }, good[1], good[2]]],
    ['the wrong winner', 'Chennai won a close one.', good],
    ['the same highlight twice', 'Fine.', [good[0], good[0], good[2]]],
    ['a fact that does not exist', 'Fine.', [good[0], good[1], { fact: 9, text: 'Great.' }]],
    ['two highlights', 'Fine.', good.slice(0, 2)],
  ])('refuses %s', (_, summary, highlights) => expect(check(summary, highlights)).toBeTruthy());
});

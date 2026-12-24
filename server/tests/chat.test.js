import { createServer } from 'node:http';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import WebSocket from 'ws';
import { createApp } from '../src/app.js';
import { signToken } from '../src/auth/tokens.js';
import { config } from '../src/config.js';
import { closePool, query } from '../src/db/pool.js';
import { createUser } from '../src/db/users.js';
import { attachHub } from '../src/ws/hub.js';

const app = createApp();
const PATH = '/api/matches/demo/chat';
let fan;

async function newFan(name) {
  const user = await createUser({ email: `${name}@test.com`, passwordHash: 'x', name });
  return { ...user, token: signToken(user) };
}
const say = (text, who = fan) => request(app).post(PATH).set('Authorization', `Bearer ${who.token}`).send({ text });
const history = async () => (await request(app).get(PATH)).body.messages.map((m) => m.text);

// Pretends to be Groq. `answer` is the verdict, or a function that fails.
function fakeAi(answer) {
  vi.stubEnv('GROQ_API_KEY', 'test-key');
  const ai = vi.fn(async (...args) => (typeof answer === 'function' ? answer(...args)
    : Response.json({ choices: [{ message: { content: JSON.stringify(answer) } }] })));
  vi.stubGlobal('fetch', ai);
  return ai;
}

beforeEach(async () => {
  vi.stubEnv('GROQ_API_KEY', ''); // never the real AI in tests
  await query('TRUNCATE users, chat_messages RESTART IDENTITY CASCADE');
  fan = await newFan('Asha');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
afterAll(closePool);

describe('Sending and reading', () => {
  it('stores a message and shows it to everyone, oldest first', async () => {
    const res = await say('  What a   shot! ');
    expect(res.status).toBe(201);
    expect(res.body.message).toMatchObject({ matchId: 'demo', userId: fan.id, name: 'Asha', text: 'What a shot!' });
    expect(JSON.stringify(res.body)).not.toContain('@test.com');
    await say('Six more!');
    expect(await history()).toEqual(['What a shot!', 'Six more!']);
  });

  it('needs a login', async () => {
    expect((await request(app).post(PATH).send({ text: 'hi' })).status).toBe(401);
  });

  it.each([[undefined], [''], ['   '], [42], ['x'.repeat(281)]])('refuses bad text %#', async (text) => {
    expect((await say(text)).status).toBe(400);
  });

  it('answers 404 for an unknown match', async () => {
    expect((await request(app).get('/api/matches/nope/chat')).status).toBe(404);
  });
});

describe('Rate limit', () => {
  it('lets exactly the limit through, even when all are sent at once', async () => {
    const results = await Promise.all(Array.from({ length: 12 }, (_, i) => say(`message ${i}`)));
    expect(results.filter((r) => r.status === 201)).toHaveLength(config.chatLimit);
    const refused = results.find((r) => r.status === 429);
    expect(refused.body.code).toBe('rate-limited');
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
    expect(await history()).toHaveLength(config.chatLimit);
  });

  it('is per fan, and opens again after the window', async () => {
    for (let i = 0; i < config.chatLimit; i++) await say(`message ${i}`);
    expect((await say('one more')).status).toBe(429);
    expect((await say('hello', await newFan('Ravi'))).status).toBe(201);
    await query("UPDATE chat_messages SET created_at = created_at - interval '11 seconds'");
    expect((await say('one more')).status).toBe(201);
  });

  it('counts refused messages, and asks the AI nothing once over the limit', async () => {
    const ai = fakeAi({ allow: false, reason: 'abuse' });
    for (let i = 0; i < config.chatLimit; i++) expect((await say('rude')).status).toBe(422);
    expect((await say('rude')).status).toBe(429);
    expect(ai).toHaveBeenCalledTimes(config.chatLimit);
  });
});

describe('Moderation', () => {
  it('rules refuse abuse without asking the AI; it is recorded but never shown', async () => {
    const ai = fakeAi({ allow: true, reason: 'ok' });
    const res = await say('you are shit');
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({ code: 'blocked', reason: 'abuse' });
    expect(ai).not.toHaveBeenCalled();
    expect(await history()).toEqual([]);
    const { rows } = await query('SELECT status, reason, moderated_by FROM chat_messages');
    expect(rows).toEqual([{ status: 'blocked', reason: 'abuse', moderated_by: 'rules' }]);
  });

  it('the AI can refuse what the rules let through', async () => {
    const ai = fakeAi({ allow: false, reason: 'hate' });
    expect((await say('something hateful')).body.reason).toBe('hate');
    expect(await history()).toEqual([]);
    const sent = JSON.parse(ai.mock.calls[0][1].body);
    expect(sent.messages[1]).toEqual({ role: 'user', content: '{"message":"something hateful"}' });
  });

  it.each([
    ['is down', () => { throw new Error('offline'); }],
    ['is over its limit', () => new Response('', { status: 429 })],
    ['answers nonsense', () => Response.json({ choices: [{ message: { content: 'sure!' } }] })],
  ])('chat keeps working when the AI %s', async (_, answer) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fakeAi(answer);
    expect((await say('Good over')).status).toBe(201);
    expect((await say('you are shit')).status).toBe(422);
  });
});

describe('Live delivery', () => {
  it('pushes allowed messages, and only those, to connected fans', async () => {
    const server = createServer(app);
    const hub = attachHub(server);
    await new Promise((r) => server.listen(0, r));
    const ws = new WebSocket(`ws://localhost:${server.address().port}/ws?matchId=demo`);
    const got = [];
    ws.on('message', (data) => got.push(JSON.parse(data)));
    await new Promise((resolve, reject) => { ws.on('open', resolve); ws.on('error', reject); });
    try {
      await say('you are shit');
      const { body } = await say('Howzat!');
      await expect.poll(() => got.filter((m) => m.type === 'chat')).toEqual([{ type: 'chat', matchId: 'demo', message: body.message }]);
    } finally {
      ws.terminate();
      hub.close();
      await new Promise((r) => server.close(r));
    }
  });
});

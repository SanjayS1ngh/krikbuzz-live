import { createECDH, randomBytes } from 'node:crypto';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { generateRequestDetails } from 'web-push';
import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { seededRng } from '../src/cricket/outcomes.js';
import { closePool, query } from '../src/db/pool.js';
import { saveSubscription } from '../src/db/push.js';
import { startWicketAlerts } from '../src/push/alerts.js';
import { isPushAddress } from '../src/push/subscription.js';
import { Simulator } from '../src/sim/simulator.js';

const app = createApp();
const URL = '/api/matches/demo/alerts';
const wicket = { wicket: 'bowled' };
let sim;
let stop;

// What a real browser would send us, with real keys.
function browser(name) {
  const ecdh = createECDH('prime256v1');
  return {
    endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
    keys: { p256dh: ecdh.generateKeys('base64url'), auth: randomBytes(16).toString('base64url') },
  };
}
const turnOn = (subscription) => request(app).post(URL).send({ subscription });
const saved = async () => (await query('SELECT endpoint FROM push_subscriptions ORDER BY 1')).rows.map((r) => r.endpoint.split('/').at(-1));

beforeEach(async () => {
  await query('TRUNCATE balls, push_subscriptions CASCADE');
  sim = new Simulator({ matchId: 'demo', intervalMs: 999999, oversPerInnings: 20, rng: seededRng(3) });
  await sim.init();
});
afterEach(() => { stop?.(); vi.restoreAllMocks(); });
afterAll(closePool);

describe('Turning alerts on and off', () => {
  it('gives the same public key every time', async () => {
    const [a, b] = await Promise.all([request(app).get(URL), request(app).get(URL)]);
    expect(a.body.publicKey).toMatch(/^[\w-]{87}$/);
    expect(b.body).toEqual(a.body);
    expect(JSON.stringify(a.body)).not.toContain('private');
  });

  it('saves a browser once, and forgets it when asked', async () => {
    const phone = browser('a');
    const res = await turnOn(phone);
    expect(res.status).toBe(201);
    expect(new Date(res.body.until).getTime()).toBeGreaterThan(Date.now() + (config.pushHours - 0.1) * 3_600_000);
    await turnOn(phone);
    expect(await saved()).toEqual(['a']);
    expect((await request(app).delete(URL).send({ endpoint: phone.endpoint })).status).toBe(204);
    expect(await saved()).toEqual([]);
  });

  it('refuses addresses that are not a push service, and broken keys', async () => {
    for (const bad of ['http://fcm.googleapis.com/x', 'https://localhost/x', 'https://10.0.0.1/x', 'https://fcm.googleapis.com.evil.example/x',
      'https://evil.example/fcm.googleapis.com', 'https://user@fcm.googleapis.com/x', 'https://fcm.googleapis.com:8080/x', 'nonsense', null]) {
      expect(isPushAddress(bad), String(bad)).toBe(false);
      expect((await turnOn({ ...browser('a'), endpoint: bad })).status).toBe(400);
    }
    for (const good of ['https://web.push.apple.com/x', 'https://updates.push.services.mozilla.com/x', 'https://wns2-by3p.notify.windows.com/x']) {
      expect(isPushAddress(good), good).toBe(true);
    }
    expect((await turnOn({ ...browser('a'), keys: { p256dh: 'abc', auth: 'abc' } })).status).toBe(400);
    expect((await turnOn(undefined)).status).toBe(400);
  });
});

describe('Room for subscriptions', () => {
  const sub = (endpoint) => ({ endpoint, p256dh: 'k', auth: 'a' });
  it('when full, refuses new phones but lets those on the list renew', async () => {
    expect(await saveSubscription('demo', sub('one'), 3, 2)).toBeTruthy();
    expect(await saveSubscription('demo', sub('two'), 3, 2)).toBeTruthy();
    expect(await saveSubscription('demo', sub('three'), 3, 2)).toBeNull();
    expect(await saveSubscription('demo', sub('one'), 3, 2)).toBeTruthy();
  });
  it('does not count alerts that have ended', async () => {
    await saveSubscription('demo', sub('one'), 3, 1);
    await query("UPDATE push_subscriptions SET expires_at = now() - interval '1 second'");
    expect(await saveSubscription('demo', sub('two'), 3, 1)).toBeTruthy();
  });
  it('takes half hours', async () => {
    for (let i = 0; i < 2; i++) { // new, and renewed
      const minutes = (new Date(await saveSubscription('demo', sub('one'), 0.5)) - Date.now()) / 60_000;
      expect(minutes).toBeGreaterThan(29);
      expect(minutes).toBeLessThan(31);
    }
  });
});

describe('Sending', () => {
  it('sends a wicket, not other balls, and not again before the gap is over', async () => {
    await turnOn(browser('a'));
    const send = vi.fn(async () => {});
    stop = startWicketAlerts({ send });
    await sim.step({ runsBat: 6 });
    await sim.step(wicket);
    await expect.poll(() => send.mock.calls.length).toBe(1);
    const [to, text, options] = send.mock.calls[0];
    expect(JSON.parse(text)).toEqual({ title: 'WICKET! Arjun Mehta, bowled', body: expect.stringMatching(/^Mumbai Mavericks 6\/1 after 0\.2 overs\. Bowler: .+\.$/) });
    // The real library accepts all of it: address, keys, our own keys and the options.
    const details = generateRequestDetails(to, text, options);
    expect(details.headers.Authorization).toMatch(/^vapid /);
    expect(details.body.length).toBeGreaterThan(0);

    await sim.step(wicket);
    await sim.step({ runsBat: 0 });
    expect(send).toHaveBeenCalledTimes(1);
    await query("UPDATE push_subscriptions SET last_sent_at = now() - interval '1 hour'");
    await sim.step(wicket);
    await expect.poll(() => send.mock.calls.length).toBe(2);
  });

  it('forgets a browser that is gone, keeps one with a passing problem, and still tells the rest', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const name of ['fine', 'gone', 'busy']) await turnOn(browser(name));
    const told = [];
    stop = startWicketAlerts({
      send: async ({ endpoint }) => {
        if (endpoint.endsWith('gone')) throw Object.assign(new Error('gone'), { statusCode: 410 });
        if (endpoint.endsWith('busy')) throw Object.assign(new Error('busy'), { statusCode: 503 });
        told.push(endpoint);
      },
    });
    await sim.step(wicket);
    await expect.poll(saved).toEqual(['busy', 'fine']);
    expect(told).toHaveLength(1);
  });

  it('stops by itself when the hours are over', async () => {
    await turnOn(browser('a'));
    await query("UPDATE push_subscriptions SET expires_at = now() - interval '1 second'");
    const send = vi.fn(async () => {});
    stop = startWicketAlerts({ send });
    await sim.step(wicket);
    await expect.poll(saved).toEqual([]);
    expect(send).not.toHaveBeenCalled();
  });

  it('a stuck push service never holds up the balls', async () => {
    await turnOn(browser('a'));
    stop = startWicketAlerts({ send: () => new Promise(() => {}) });
    const balls = [];
    for (const b of [wicket, wicket, {}]) balls.push(await sim.step(b));
    expect(balls.map((b) => b.seq)).toEqual([1, 2, 3]);
  });
});

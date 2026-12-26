import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { closePool, query } from '../src/db/pool.js';
import { createUser } from '../src/db/users.js';
import { hashPassword } from '../src/auth/password.js';

const app = createApp();

const fan = { email: 'Fan@Example.com', password: 'password123', name: 'Fan One' };

beforeEach(async () => {
  await query('TRUNCATE users RESTART IDENTITY CASCADE');
});

afterAll(async () => {
  await closePool();
});

async function makeAdmin() {
  await createUser({
    email: 'admin@example.com',
    passwordHash: await hashPassword('adminpass123'),
    name: 'Admin',
    role: 'admin',
  });
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@example.com', password: 'adminpass123' });
  return res.body.token;
}

describe('GET /api/health', () => {
  it('returns status ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});

describe('POST /api/auth/signup', () => {
  it('creates a fan and returns token + user without the password hash', async () => {
    const res = await request(app).post('/api/auth/signup').send(fan);
    expect(res.status).toBe(201);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.user).toEqual({ id: 1, email: 'fan@example.com', name: 'Fan One', role: 'fan' });
    expect(JSON.stringify(res.body)).not.toContain('password');
  });

  it('ignores a role sent by the client', async () => {
    const res = await request(app).post('/api/auth/signup').send({ ...fan, role: 'admin' });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('fan');
  });

  it('rejects a duplicate email, case-insensitively, with 409', async () => {
    await request(app).post('/api/auth/signup').send(fan);
    const res = await request(app)
      .post('/api/auth/signup')
      .send({ ...fan, email: 'FAN@example.COM' });
    expect(res.status).toBe(409);
  });

  it.each([
    [{ ...fan, email: 'not-an-email' }],
    [{ ...fan, password: 'short' }],
    [{ ...fan, name: '' }],
    [{ ...fan, name: '\u200B \u202E' }], // nothing you can see
    [{ ...fan, name: 'chutiya' }],
    [{ ...fan, name: 'www.bets.example' }],
    [{ ...fan, password: 'क'.repeat(25) }], // 75 bytes: bcrypt would ignore the end
    [{}],
  ])('rejects invalid input with 400: %j', async (body) => {
    const res = await request(app).post('/api/auth/signup').send(body);
    expect(res.status).toBe(400);
  });

  it('accepts a Hindi password that fits, and tidies the name', async () => {
    const res = await request(app).post('/api/auth/signup').send({ ...fan, password: 'क'.repeat(24), name: '  आशा\n  Rao ' });
    expect(res.status).toBe(201);
    expect(res.body.user.name).toBe('आशा Rao');
  });

  it('stores a bcrypt hash, never the plain password', async () => {
    await request(app).post('/api/auth/signup').send(fan);
    const { rows } = await query('SELECT password_hash FROM users');
    expect(rows[0].password_hash).not.toBe(fan.password);
    expect(rows[0].password_hash).toMatch(/^\$2[aby]\$/);
  });
});

describe('POST /api/auth/login', () => {
  beforeEach(async () => {
    await request(app).post('/api/auth/signup').send(fan);
  });

  it('logs in with the right password', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'fan@example.com', password: fan.password });
    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.user.email).toBe('fan@example.com');
  });

  it('gives the same 401 for a wrong password and an unknown email', async () => {
    const wrong = await request(app)
      .post('/api/auth/login')
      .send({ email: 'fan@example.com', password: 'wrongpassword' });
    const unknown = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: 'whatever123' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
  });
});

describe('Bearer token auth', () => {
  it('GET /api/auth/me works with a valid token', async () => {
    const { body } = await request(app).post('/api/auth/signup').send(fan);
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${body.token}`);
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe('fan@example.com');
  });

  it('returns 401 without a token', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
  });

  it('rejects a forged admin token signed with the wrong secret', async () => {
    const forged = jwt.sign({ sub: '1', role: 'admin' }, 'attacker-secret');
    const res = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${forged}`);
    expect(res.status).toBe(401);
  });
});

describe('Roles enforced on the server', () => {
  it('POST /simulate: no token -> 401', async () => {
    const res = await request(app).post('/api/matches/demo/simulate');
    expect(res.status).toBe(401);
  });

  it('POST /simulate: fan -> 403', async () => {
    const { body } = await request(app).post('/api/auth/signup').send(fan);
    const res = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${body.token}`);
    expect(res.status).toBe(403);
  });

  it('POST /simulate: admin passes the guard', async () => {
    const token = await makeAdmin();
    const res = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
  });
});

describe('Too many tries', () => {
  it('stops guessing one account, but not other accounts or other people', async () => {
    const app2 = createApp();
    const login = (ip, email, password) => request(app2).post('/api/auth/login').set('X-Real-IP', ip).send({ email, password });
    await request(app2).post('/api/auth/signup').send(fan);
    for (let i = 0; i < config.loginFails; i++) expect((await login('1.1.1.1', fan.email, 'wrong-one')).status).toBe(401);

    const stopped = await login('1.1.1.1', ' FAN@example.com', fan.password);
    expect(stopped.status).toBe(429);
    expect(stopped.body).toMatchObject({ code: 'rate-limited', retryAfter: expect.any(Number) });
    expect(Number(stopped.headers['retry-after'])).toBeGreaterThan(0);
    expect((await login('1.1.1.1', 'other@example.com', 'wrong-one')).status).toBe(401);
    expect((await login('2.2.2.2', fan.email, fan.password)).status).toBe(200);
  });

  it('successful logins never count', async () => {
    const app2 = createApp();
    await request(app2).post('/api/auth/signup').send(fan);
    for (let i = 0; i < config.loginFails + 3; i++) {
      expect((await request(app2).post('/api/auth/login').send({ email: fan.email, password: fan.password })).status).toBe(200);
    }
  });

  it('limits signups from one address', async () => {
    const app2 = createApp();
    const signup = (ip) => request(app2).post('/api/auth/signup').set('X-Real-IP', ip).send({});
    for (let i = 0; i < config.signupLimit; i++) await signup('3.3.3.3');
    expect((await signup('3.3.3.3')).status).toBe(429);
    expect((await signup('4.4.4.4')).status).toBe(400);
  });
});

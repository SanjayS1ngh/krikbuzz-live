// Smoke test for auth on a running server (local or live).
// Usage: node scripts/smoke-auth.mjs https://your-app.up.railway.app
// Creates a throwaway fan account and checks the auth contract end to end.

const base = (process.argv[2] || 'http://localhost:3000').replace(/\/$/, '');
const email = `smoke-${Date.now()}@example.com`;
const password = 'smoke-pass-123';
let failed = 0;

async function call(method, path, body, token) {
  const res = await fetch(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch { /* not JSON */ }
  return { status: res.status, json };
}

function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + detail}`);
  if (!ok) failed++;
}

const health = await call('GET', '/api/health');
check('health returns ok', health.status === 200 && health.json?.status === 'ok', JSON.stringify(health));

const signup = await call('POST', '/api/auth/signup', { email, password, name: 'Smoke', role: 'admin' });
check('signup 201 with token', signup.status === 201 && !!signup.json?.token, JSON.stringify(signup));
check('signup ignores role, user is fan', signup.json?.user?.role === 'fan', JSON.stringify(signup.json?.user));
check('no password in response', !JSON.stringify(signup.json).includes('password'));

const dup = await call('POST', '/api/auth/signup', { email: email.toUpperCase(), password, name: 'Smoke' });
check('duplicate email 409', dup.status === 409, JSON.stringify(dup));

const login = await call('POST', '/api/auth/login', { email, password });
check('login 200 with token', login.status === 200 && !!login.json?.token, JSON.stringify(login));

const wrong = await call('POST', '/api/auth/login', { email, password: 'wrong-password' });
const unknown = await call('POST', '/api/auth/login', { email: 'nobody-' + email, password });
check('wrong password 401', wrong.status === 401);
check('unknown email 401, same message', unknown.status === 401 && wrong.json?.error === unknown.json?.error);

const me = await call('GET', '/api/auth/me', null, login.json?.token);
check('me with token 200', me.status === 200 && me.json?.user?.email === email, JSON.stringify(me));
check('me without token 401', (await call('GET', '/api/auth/me')).status === 401);

const simNoToken = await call('POST', '/api/matches/demo/simulate');
check('simulate without token 401', simNoToken.status === 401, JSON.stringify(simNoToken));
const simFan = await call('POST', '/api/matches/demo/simulate', null, login.json?.token);
check('simulate as fan 403', simFan.status === 403, JSON.stringify(simFan));

console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);

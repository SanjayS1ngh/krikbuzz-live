// Checks M4 on a running server: three fans guess the next over, one bucket each,
// then we wait for that over to finish and check the lock, the points and the
// live leaderboard. Takes about 40 seconds.
// Usage: node scripts/check-predictions.mjs https://your-app.up.railway.app
// It creates three fan accounts called "Live check".

const base = (process.argv[2] || 'http://localhost:3000').replace(/\/$/, '');
const BUCKETS = ['0-5', '6-10', '11+'];
let failed = 0;

function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  ${JSON.stringify(detail)}`}`);
  if (!ok) failed++;
}

async function call(path, { token, body } = {}) {
  const res = await fetch(`${base}/api${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, json: await res.json() };
}
const M = '/matches/demo';

const fans = await Promise.all(BUCKETS.map(async (bucket, i) => {
  const email = `check-predictions-${Date.now()}-${i}@example.com`;
  const { json } = await call('/auth/signup', { body: { email, password: `pw-${Math.random()}`, name: 'Live check' } });
  return { bucket, token: json.token, id: json.user.id };
}));

// Listen like a fan does.
const balls = [];
const boards = [];
const { json: before } = await call(M);
const ws = new WebSocket(`${base.replace(/^http/, 'ws')}/ws?matchId=demo&since=${before.match.lastSeq}`);
ws.onmessage = ({ data }) => {
  const message = JSON.parse(data);
  if (message.type === 'ball') balls.push(message);
  if (message.type === 'leaderboard') boards.push(message);
};
const until = async (test, seconds) => {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await new Promise((r) => setTimeout(r, 50))) if (test()) return true;
  return false;
};

// Start early in an over, so all guesses fit in. Skip the end of an innings,
// where the next over may never be bowled.
const early = await until(() => {
  const b = balls.at(-1);
  return b && b.ballInOver <= 3 && !b.inningsComplete && b.over < 20 && b.score.wickets < 8;
}, 60);
if (!early) throw new Error('No suitable over found in 60 s: run it again');
const now = balls.at(-1);
const target = { innings: now.innings, over: now.over + 1 };
console.log(`ball ${now.over}.${now.ballInOver} just bowled; guessing over ${target.over}`);

const guesses = await Promise.all(fans.map((f) => call(`${M}/predictions`, { token: f.token, body: { ...target, bucket: f.bucket } })));
check('guesses for the next over are accepted', guesses.every((g) => g.status === 201), guesses);
const { token } = fans[0];
const refused = await Promise.all([
  call(`${M}/predictions`, { token, body: { ...target, bucket: '11+' } }),
  call(`${M}/predictions`, { token, body: { innings: now.innings, over: now.over, bucket: '0-5' } }),
  call(`${M}/predictions`, { token, body: { ...target, bucket: 'lots' } }),
  call(`${M}/predictions`, { body: { ...target, bucket: '0-5' } }),
]);
check('second guess 409, started over 409, bad bucket 400, no login 401', refused.map((r) => r.status).join() === '409,409,400,401', refused);

const inOver = () => balls.filter((b) => b.innings === target.innings && b.over === target.over);
await until(() => inOver().length > 0, 40);
const late = await call(`${M}/predictions`, { token, body: { ...target, bucket: '0-5' } });
check('locked once the over starts', late.status === 409 && late.json.code === 'locked', late);

const ended = () => inOver().find((b) => (b.legal && b.ballInOver === 6) || b.inningsComplete);
await until(ended, 40);
const boardCount = boards.length;
const pushed = await until(() => boards.length > boardCount || boards.some((m) => m.leaderboard.some((r) => fans.some((f) => f.id === r.userId))), 3);
check('new leaderboard pushed over the WebSocket within 3 s', pushed);

const runs = inOver().reduce((sum, b) => sum + b.runsBat + b.extras, 0);
const right = runs <= 5 ? 0 : runs <= 10 ? 1 : 2;
const expected = BUCKETS.map((_, i) => [10, 3, 0][Math.abs(i - right)]);
const results = await Promise.all(fans.map((f) => call(`${M}/predictions`, { token: f.token })));
const points = results.map((r) => r.json.predictions[0].points);
check(`over ${target.over} went for ${runs}: points ${expected}`, points.join() === expected.join(), points);

const { json: { leaderboard } } = await call(`${M}/leaderboard`);
check('leaderboard is sorted by points', leaderboard.every((r, i) => i === 0 || leaderboard[i - 1].points >= r.points), leaderboard);
check('leaderboard shows no email addresses', !JSON.stringify(leaderboard).includes('@'));

ws.close();
console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);

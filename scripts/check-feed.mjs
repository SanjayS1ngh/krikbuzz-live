// Watches the live demo match over HTTP and checks the M2 contract:
// balls keep coming (at least one every 3 s), seq rises by exactly 1, and the
// overs/run-rate numbers match legal balls.
// Usage: node scripts/check-feed.mjs https://your-app.up.railway.app [seconds]

const base = (process.argv[2] || 'http://localhost:3000').replace(/\/$/, '');
const seconds = Number(process.argv[3]) || 15;
let failed = 0;

function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + detail}`);
  if (!ok) failed++;
}

async function get(path) {
  const res = await fetch(base + path);
  return { status: res.status, json: await res.json() };
}

const matches = await get('/api/matches');
check('GET /api/matches lists demo', matches.json.matches?.some((m) => m.id === 'demo'));

const detail = await get('/api/matches/demo');
const startSeq = detail.json.match.lastSeq;
console.log(`demo is at seq ${startSeq}, score ${JSON.stringify(detail.json.match.current?.score)}`);

console.log(`watching for ${seconds}s...`);
await new Promise((r) => setTimeout(r, seconds * 1000));

const { json } = await get(`/api/matches/demo/balls?since=${startSeq}`);
const balls = json.balls;
check(`new balls arrived (${balls.length})`, balls.length >= Math.floor(seconds / 3));

const seqsOk = balls.every((b, i) => b.seq === startSeq + i + 1);
check('seq rises by exactly 1 each ball', seqsOk, balls.map((b) => b.seq).join(','));
check('every message has type "ball"', balls.every((b) => b.type === 'ball'));

const gaps = balls.slice(1).map((b, i) => Date.parse(b.at) - Date.parse(balls[i].at));
const maxGap = Math.max(0, ...gaps);
check(`max gap between balls ${maxGap} ms (<= 3000)`, maxGap <= 3000);

const overs = (lb) => `${Math.floor(lb / 6)}.${lb % 6}`;
const scoreOk = balls.every((b) => {
  const [o, r] = b.score.overs.split('.').map(Number);
  const legal = o * 6 + r;
  const rate = legal ? Math.round((b.score.runs * 600) / legal) / 100 : 0;
  return b.score.overs === overs(legal) && b.score.runRate === rate;
});
check('overs and run rate consistent with legal balls', scoreOk);

console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);

// The M3 test, like the graders': 50 fans on the live link, every ball to every
// fan within 1 second, plus one fan who drops off and reconnects.
// Usage: node scripts/load-test-ws.mjs https://your-app.up.railway.app [clients] [seconds]
// Needs Node 22+ (built-in WebSocket). Takes about 30 seconds.
//
// Delay = when this computer received the ball minus the ball's saved time on the
// server, so it depends on this computer's clock. The spread (first fan to last
// fan) uses one clock only and is always exact.

const base = (process.argv[2] || 'http://localhost:3000').replace(/\/$/, '');
const clients = Number(process.argv[3]) || 50;
const seconds = Number(process.argv[4]) || 25;
const wsBase = base.replace(/^http/, 'ws');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;

function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + detail}`);
  if (!ok) failed++;
}

function connect(since) {
  const ws = new WebSocket(`${wsBase}/ws?matchId=demo&since=${since}`);
  const fan = { ws, got: [], closed: false };
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.type === 'ball') fan.got.push({ seq: msg.seq, at: Date.parse(msg.at), received: Date.now() });
  };
  ws.onclose = () => { fan.closed = true; };
  return new Promise((resolve, reject) => {
    ws.onopen = () => resolve(fan);
    ws.onerror = () => reject(new Error('could not connect'));
  });
}

const inOrder = (got, since) => got.every((b, i) => b.seq === since + 1 + i);
const currentSeq = async () => (await (await fetch(`${base}/api/matches/demo`)).json()).match.lastSeq;

const start = await currentSeq();
const fans = await Promise.all(Array.from({ length: clients }, () => connect(start)));
const dropper = await connect(start);
console.log(`${clients} fans connected at seq ${start}, watching for ${seconds}s...`);
const liveFrom = Date.now();

// The dropper watches for a third of the time, loses signal for a third, then returns.
await sleep((seconds * 1000) / 3);
dropper.ws.close();
const before = [...dropper.got];
const lastSeen = before.at(-1)?.seq ?? start;
await sleep((seconds * 1000) / 3);
const missed = (await currentSeq()) - lastSeen;
const back = await connect(lastSeen);
await sleep((seconds * 1000) / 3);
await sleep(1000); // let the last ball reach everyone

// Judge only balls every fan has had at least a second to receive.
const end = Math.max(...fans.map((f) => f.got.at(-1)?.seq ?? start));
check('no fan was disconnected', fans.every((f) => !f.closed));
check(`balls arrived (${end - start})`, end - start >= Math.floor(seconds / 3));
check(
  `every ball reached all ${clients} fans, in order, no gaps or repeats`,
  fans.every((f) => inOrder(f.got, start) && f.got.length >= end - start - 1),
  fans.map((f) => f.got.length).join(','),
);

const bySeq = new Map();
for (const f of fans) {
  for (const b of f.got) {
    if (b.at < liveFrom) continue; // replayed while connecting, not live
    if (!bySeq.has(b.seq)) bySeq.set(b.seq, []);
    bySeq.get(b.seq).push(b);
  }
}
const live = [...bySeq.values()];
const spreads = live.map((bs) => Math.max(...bs.map((b) => b.received)) - Math.min(...bs.map((b) => b.received)));
const delays = live.flat().map((b) => b.received - b.at).sort((a, b) => a - b);
const p = (q) => delays[Math.min(delays.length - 1, Math.floor(delays.length * q))];
console.log(`      delay: median ${p(0.5)} ms, p95 ${p(0.95)} ms, slowest ${delays.at(-1)} ms`);
check(`slowest fan got each ball within 1 s (${delays.at(-1)} ms)`, delays.at(-1) <= 1000);
check(`first fan to last fan: at most ${Math.max(...spreads)} ms apart`, Math.max(...spreads) <= 1000);

check(`the dropped fan really missed balls (${missed})`, missed > 0);
check(
  'after reconnecting it has every ball, in order, no gaps or repeats',
  inOrder([...before, ...back.got], start) && back.got.length >= missed,
  [...before, ...back.got].map((b) => b.seq).join(','),
);

for (const f of [...fans, back]) f.ws.close();
console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);

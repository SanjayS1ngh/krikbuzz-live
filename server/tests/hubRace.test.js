import { createServer } from 'node:http';
import { afterEach, expect, it, vi } from 'vitest';
import WebSocket from 'ws';

// The database is faked here so the test controls exactly what happens when.
vi.mock('../src/db/balls.js', () => ({
  getMatch: async () => ({ id: 'demo' }),
  lastBall: async () => null,
  publicBall: (row) => ({ type: 'ball', matchId: 'demo', seq: row.seq }),
  ballsSince: vi.fn(),
}));

const { ballsSince } = await import('../src/db/balls.js');
const { bus } = await import('../src/events.js');
const { attachHub } = await import('../src/ws/hub.js');

let server;
let hub;
let ws;

afterEach(async () => {
  ws.terminate();
  hub.close();
  await new Promise((r) => server.close(r));
});

async function connect() {
  server = createServer();
  hub = attachHub(server);
  await new Promise((r) => server.listen(0, r));
  ws = new WebSocket(`ws://localhost:${server.address().port}/ws?matchId=demo&since=0`);
  const fan = { seqs: [], closed: null };
  ws.on('message', (data) => fan.seqs.push(JSON.parse(data).seq));
  ws.on('close', (code) => { fan.closed = code; });
  ws.on('error', () => {});
  return fan;
}

it('keeps a fan when a ball is saved and announced during their catch-up read', async () => {
  ballsSince
    .mockImplementationOnce(async () => {
      // This read started before ball 1 was saved, so it finds nothing. Ball 1 is
      // announced before the empty answer gets back to the hub.
      bus.emit('ball', { type: 'ball', matchId: 'demo', seq: 1 });
      return { rows: [], hasMore: false };
    })
    .mockImplementationOnce(async () => ({ rows: [{ seq: 1 }], hasMore: false }));

  const fan = await connect();
  await expect.poll(() => fan.seqs.length || fan.closed).toBeTruthy();
  expect(fan).toEqual({ seqs: [1], closed: null });

  bus.emit('ball', { type: 'ball', matchId: 'demo', seq: 2 }); // and it is live now
  await expect.poll(() => fan.seqs).toEqual([1, 2]);
});

it('gives up on a ball that was announced but never saved', async () => {
  ballsSince.mockImplementation(async () => {
    bus.emit('ball', { type: 'ball', matchId: 'demo', seq: 1 });
    return { rows: [], hasMore: false };
  });
  const fan = await connect();
  await expect.poll(() => fan.closed).toBe(1011); // the fan reconnects and tries again
});

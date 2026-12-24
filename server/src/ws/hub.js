import { WebSocketServer } from 'ws';
import { ballsSince, getMatch, lastBall, publicBall } from '../db/balls.js';
import { bus } from '../events.js';

// The WebSocket hub: keeps every fan's connection and pushes each ball to all of them.
//
//   /ws?matchId=<id>&since=<seq>
//
// Each client remembers lastSeq, the last ball we sent it. One rule keeps every
// fan correct: only ever send ball lastSeq + 1 next. If that isn't the ball we
// have in hand, fetch the missing ones from the database first. The simulator
// saves a ball BEFORE announcing it, so an announced ball is always in the database.

const REPLAY_PAGE = 500; // balls read from the database at a time
const HEARTBEAT_MS = 30_000;
const MAX_BUFFERED_BYTES = 1_000_000; // a client this far behind is dropped

export function attachHub(server, { heartbeatMs = HEARTBEAT_MS } = {}) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  const rooms = new Map(); // matchId -> Set of clients watching it

  // A WebSocket starts life as an HTTP "upgrade" request. Check it before accepting.
  server.on('upgrade', async (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname !== '/ws') return reject(socket, 404, 'Not Found');

      const matchId = url.searchParams.get('matchId');
      const sinceParam = url.searchParams.get('since');
      const since = sinceParam === null || sinceParam === '' ? null : Number(sinceParam);
      if (!matchId || (since !== null && (!Number.isSafeInteger(since) || since < 0))) {
        return reject(socket, 400, 'Bad Request');
      }
      if (!(await getMatch(matchId))) return reject(socket, 404, 'Not Found');

      wss.handleUpgrade(req, socket, head, (ws) => addClient(ws, matchId, since));
    } catch (err) {
      console.error('WebSocket upgrade failed:', err.message);
      reject(socket, 500, 'Internal Server Error');
    }
  });

  async function addClient(ws, matchId, since) {
    const client = {
      ws,
      matchId,
      lastSeq: 0,
      newestSeq: 0, // newest ball announced while we were busy catching up
      catchingUp: true,
      alive: true,
    };
    ws.on('pong', () => { client.alive = true; });
    ws.on('error', () => ws.terminate());
    ws.on('close', () => removeClient(client));

    // Join the room BEFORE reading the database. A ball bowled while we read is
    // then noted in newestSeq, so nothing can slip between replay and live.
    if (!rooms.has(matchId)) rooms.set(matchId, new Set());
    rooms.get(matchId).add(client);

    try {
      const last = await lastBall(matchId);
      const current = last ? last.seq : 0;
      // No since: start from now. A since from the future is treated as "up to date".
      client.lastSeq = since === null ? current : Math.min(since, current);
      await catchUp(client);
    } catch (err) {
      failClient(client, err);
    }
  }

  function removeClient(client) {
    const room = rooms.get(client.matchId);
    room?.delete(client);
    if (room?.size === 0) rooms.delete(client.matchId);
  }

  // Send everything after lastSeq from the database, in order, page by page,
  // until the client is level with the newest announced ball. Then go live.
  async function catchUp(client) {
    client.catchingUp = true;
    for (;;) {
      const announced = client.newestSeq; // what this read is certain to include
      const { rows, hasMore } = await ballsSince(client.matchId, client.lastSeq, REPLAY_PAGE);
      for (const row of rows) {
        client.lastSeq = row.seq;
        // Wait for the last message of a page to leave, so a long replay
        // to a slow phone doesn't pile up in server memory.
        const sent = send(client, JSON.stringify(publicBall(row)));
        if (row === rows.at(-1)) await sent;
      }
      if (client.ws.readyState !== client.ws.OPEN) return;
      if (!hasMore && client.lastSeq >= client.newestSeq) break;
      // Nothing new, although a ball announced BEFORE this read should be in it: something is
      // wrong. (A ball announced DURING the read may have just missed it: go round again.)
      if (rows.length === 0 && client.lastSeq < announced) {
        throw new Error(`ball ${announced} announced but not stored`);
      }
    }
    client.catchingUp = false; // same tick as the check above: no ball can sneak in between
  }

  function send(client, text) {
    return new Promise((resolve) => client.ws.send(text, () => resolve()));
  }

  function failClient(client, err) {
    console.error('WebSocket catch-up failed:', err.message);
    client.ws.close(1011, 'replay failed, please reconnect');
  }

  // A new ball: push it to everyone watching that match.
  function onBall(ball) {
    const room = rooms.get(ball.matchId);
    if (!room) return;
    const text = JSON.stringify(ball); // once per ball, not once per fan
    for (const client of room) {
      client.newestSeq = Math.max(client.newestSeq, ball.seq);
      if (client.catchingUp || ball.seq <= client.lastSeq) continue;

      if (client.ws.bufferedAmount > MAX_BUFFERED_BYTES) {
        // Too slow to keep up. Drop it: it reconnects with its last seq and loses nothing.
        client.ws.terminate();
      } else if (ball.seq === client.lastSeq + 1) {
        client.lastSeq = ball.seq;
        client.ws.send(text, () => {});
      } else {
        // We missed an announcement (e.g. another server was simulating): fill the gap.
        catchUp(client).catch((err) => failClient(client, err));
      }
    }
  }
  bus.on('ball', onBall);

  // Everything that isn't a ball (the leaderboard, ...): no seq and no replay,
  // because a fan who missed one simply asks for the latest over HTTP.
  function onBroadcast(message) {
    const text = JSON.stringify(message);
    for (const { ws } of rooms.get(message.matchId) ?? []) {
      if (ws.bufferedAmount <= MAX_BUFFERED_BYTES) ws.send(text, () => {});
    }
  }
  bus.on('broadcast', onBroadcast);

  // Heartbeat: a phone that loses signal never says goodbye. Ping everyone;
  // whoever didn't answer the previous ping is gone.
  const heartbeat = setInterval(() => {
    for (const room of rooms.values()) {
      for (const client of room) {
        if (!client.alive) {
          client.ws.terminate();
          continue;
        }
        client.alive = false;
        client.ws.ping();
      }
    }
  }, heartbeatMs);
  heartbeat.unref();

  return {
    // Is anyone watching this match right now?
    watching: (matchId) => rooms.has(matchId),
    // Used on shutdown: 1012 = "service restart", so clients know to reconnect.
    close() {
      clearInterval(heartbeat);
      bus.off('ball', onBall);
      bus.off('broadcast', onBroadcast);
      for (const ws of wss.clients) ws.close(1012, 'server restarting');
      wss.close();
    },
  };
}

function reject(socket, status, reason) {
  socket.end(`HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

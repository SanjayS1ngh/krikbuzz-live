# Krikbuzz Live

A real-time cricket match centre: live scoreboard, ball-by-ball feed, over predictions,
leaderboard, fan chat and "Ask the match", driven by an always-live simulated match (`demo`).

**Live:** https://server-production-057d89c0.up.railway.app ([health check](https://server-production-057d89c0.up.railway.app/api/health))

> Work in progress. This README grows as each feature lands.

## Stack

- **Server:** Node 22 + Express, `ws` for WebSockets
- **Database:** Postgres
- **Pub/sub and rate limits:** Redis
- **AI:** Groq (commentary, Ask the match, chat moderation)
- **Web client:** React + Vite (mobile-first)
- **Hosting:** Railway

## Project layout

```
server/   API, WebSocket hub, ball simulator, AI
web/      React client (coming soon)
```

## Run locally

Requires Node 22 or newer.

```bash
cd server
npm install
npm run dev
```

Then open http://localhost:3000/api/health. It should return `{"status":"ok"}`.

## API contract

| Method | Path | Status |
|---|---|---|
| GET | `/api/health` | ✅ done |
| POST | `/api/auth/signup` `{email, password, name}` → `{token, user}` | ✅ done |
| POST | `/api/auth/login` `{email, password}` → `{token, user}` | ✅ done |
| GET | `/api/auth/me` (Bearer) → `{user}` | ✅ done |
| GET | `/api/matches` → `{matches}` | ✅ done |
| GET | `/api/matches/:id` → `{match, scorecard}` | ✅ done |
| GET | `/api/matches/:id/balls?since=<seq>` → `{balls, hasMore}` | ✅ done |
| POST | `/api/matches/:id/simulate` (admin only), optional `{delivery:{runsBat:6}}` | ✅ done |
| WS | `/ws?matchId=<id>&since=<seq>` → every ball as `{"type":"ball","seq":...}` | ✅ done |

## Realtime (WebSocket)

- The hub (`server/src/ws/hub.js`) remembers `lastSeq` for each fan and only ever sends ball `lastSeq + 1` next.
- **Reconnect replay:** the fan joins the room first, then the hub sends every stored ball after `since`, in order,
  then goes live. A ball bowled during the replay is picked up before the switch, so nothing is lost or repeated.
- **Gaps heal themselves:** a ball is saved before it is announced, so if an announcement was missed the hub
  reads the missing balls from the database.
- No `since` means "from now". An unknown match is refused with 404, a bad `since` with 400.
- Pings every 30 s remove dead connections. A fan too slow to keep up is dropped and resumes from its last seq.
- Limit today: balls are announced inside one server process. Two instances need Redis pub/sub (G1).

## Live feed and the demo match

- A **simulator** plays the match `demo` forever: one ball every 2.5 s (contract: at least one per 3 s),
  20-over innings, the second side chasing the first total + 1, then a new game. `seq` never resets.
- Every delivery is stored in `balls` with its **seq** and the **score after that ball**
  (runs, wickets, legal balls, target), so the scoreboard is correct to the ball.
- **Wides and no-balls are not legal balls**: overs and run rate count legal balls only.
- The rules live in one pure function, `applyBall(state, delivery)` in `src/cricket/engine.js`,
  unit-tested in `tests/engine.test.js`. The scorecard is rebuilt with the same function.
- After a restart the simulator replays the current innings from the database and carries on.
- Only one server instance runs the simulator: it must hold a Postgres **advisory lock** (leader election).
  If that instance dies, the lock frees and another takes over.

## Auth and roles

- Passwords are stored as **bcrypt** hashes, never in plain text.
- Login returns a **JWT** (`{ sub: userId, role }`, HS256, 7 days) sent as `Authorization: Bearer <token>`.
- `requireAuth` → 401 if the token is missing, invalid or expired. `requireRole('admin')` → 403 for fans.
- **Signup always creates a fan.** The only admin is created by the server at startup from the
  `ADMIN_EMAIL` / `ADMIN_PASSWORD` environment variables. There is no API to become admin.
- Unknown email and wrong password return the same 401 message, and take the same time.

## Tests

Tests use separate databases (`krikbuzz_test_1` to `krikbuzz_test_4`, one per parallel worker), never the real one.

```bash
cd server
npm run test:railway                          # uses the Railway Postgres (needs `railway login`)
TEST_DATABASE_URL=postgresql://... npm test   # or any Postgres you choose
```

Live smoke test against a running server:

```bash
node scripts/smoke-auth.mjs https://server-production-057d89c0.up.railway.app
node scripts/check-feed.mjs https://server-production-057d89c0.up.railway.app
node scripts/load-test-ws.mjs https://server-production-057d89c0.up.railway.app   # 50 fans + a reconnect
```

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
| POST | `/api/matches/:id/simulate` (admin only) | 🔒 guard done, simulator next |

## Auth and roles

- Passwords are stored as **bcrypt** hashes, never in plain text.
- Login returns a **JWT** (`{ sub: userId, role }`, HS256, 7 days) sent as `Authorization: Bearer <token>`.
- `requireAuth` → 401 if the token is missing, invalid or expired. `requireRole('admin')` → 403 for fans.
- **Signup always creates a fan.** The only admin is created by the server at startup from the
  `ADMIN_EMAIL` / `ADMIN_PASSWORD` environment variables. There is no API to become admin.
- Unknown email and wrong password return the same 401 message, and take the same time.

## Tests

Tests use a separate `krikbuzz_test` database, never the real one.

```bash
cd server
npm run test:railway                          # uses the Railway Postgres (needs `railway login`)
TEST_DATABASE_URL=postgresql://... npm test   # or any Postgres you choose
```

Live smoke test against a running server:

```bash
node scripts/smoke-auth.mjs https://server-production-057d89c0.up.railway.app
```

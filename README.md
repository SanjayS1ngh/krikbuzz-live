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

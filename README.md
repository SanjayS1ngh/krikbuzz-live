# Krikbuzz Live

A real-time cricket match centre: live scoreboard, ball-by-ball feed, over predictions,
leaderboard, fan chat and "Ask the match", driven by an always-live simulated match (`demo`).

**Live:** https://server-production-057d89c0.up.railway.app ([health check](https://server-production-057d89c0.up.railway.app/api/health))

How it works and why: [ARCHITECTURE.md](ARCHITECTURE.md)

## Stack

- **Server:** Node 22 + Express, `ws` for WebSockets
- **Database:** Postgres
- **Rate limits and leader election:** Postgres locks (Redis pub/sub is the next step, see ARCHITECTURE.md)
- **AI:** Groq (commentary, Ask the match, chat moderation)
- **Web client:** React + Vite (mobile-first)
- **Hosting:** Railway

## Project layout

```
server/   API, WebSocket hub, ball simulator, AI
web/      React client: live scoreboard, ball-by-ball feed, scorecard, login
scripts/  Checks to run against the live link
```

## Run locally

Requires Node 22 or newer, and `railway login` (or your own Postgres in `server/.env`).

```bash
npm run build                    # installs everything and builds the web app
cd server
npm run dev:railway              # uses a separate krikbuzz_dev database, never the live match
```

Then open http://localhost:3000. With your own Postgres, use `npm run dev` instead.
To see web changes as you type, also run `npm run dev` in `web/` and open http://localhost:5173.

## Web app

- Express serves the built app, so the site, API and WebSocket share one address (no CORS).
- `web/src/useMatchFeed.js` loads the current game over HTTP, then opens the WebSocket with the last `seq`.
  If the connection drops or goes silent for 10 s it reconnects from the last `seq`, waiting longer
  (with a random part) after each failure so fans don't all return at the same instant.
- `web/src/matchState.js` works out every figure from the balls with the **same rules engine as the server**
  (`server/src/cricket/engine.js`), so the scorecard needs no extra requests and can't disagree.
- **One page per job:** Live, Scorecard, Balls, Predict, Chat and Ask, from a menu on the left (along the bottom on a phone).
  The page is in the address (`#scorecard`), so Back and sharing a link work.
- **Player portraits** (`web/src/players/`) are drawn from the app's own 3D figures by `web/tools/portraits.mjs`, so the
  pictures match the players on the pitch. The facts beside them (`web/src/players.js`) are counted from the balls;
  the "Off the field" lines are made up for fun, and the app says so.
- `web/src/stage/` draws the batter on strike and the bowler as 3D figures (three.js, built from simple shapes,
  no downloaded models). They follow the cursor, can be picked up, and act out each live ball. The figures are
  original characters. The 3D file loads after the score, pauses off screen, lowers its resolution on slow
  devices, respects reduced motion, and is skipped where 3D isn't available.
- **Installable and works offline:** the build writes a service worker (`web/src/sw.js`) that saves the app's files, and
  `savedMatch.js` keeps the last match on the phone. Opened without internet, the scorecard shows with the time it is from,
  and the live score takes over once the connection is back. The API is never served from the saved files.
- **Celebrations** (`web/src/stage/celebrate.js`): paper and happy emoji for a four, fireworks too for a six, sad emoji for a
  wicket, timed to when the ball is hit. The emoji buttons bring up twelve at a time on the fan's own screen, a touch pops
  one, and tapping the ground throws paper. The canvas does nothing between celebrations. People who prefer reduced
  motion get one still emoji for a button instead.
- Accessibility: keyboard access everywhere, focus kept inside the login dialog, 44 px buttons, reduced motion,
  and screen readers hear wickets, boundaries and results rather than every ball.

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
| POST | `/api/matches/:id/predictions` (Bearer) `{innings, over, bucket}` → `{prediction}` | ✅ done |
| GET | `/api/matches/:id/predictions` (Bearer) → `{predictions, me}`, my guesses and rank | ✅ done |
| GET | `/api/matches/:id/leaderboard` → `{leaderboard}` | ✅ done |
| GET | `/api/matches/:id/chat` → `{messages}`, the latest 50, oldest first | ✅ done |
| POST | `/api/matches/:id/chat` (Bearer) `{text}` → `{message}` | ✅ done |
| GET | `/api/matches/:id/commentary?since=<seq>` → `{commentary}`, one line per ball | ✅ done |
| POST | `/api/matches/:id/ask` (Bearer) `{question}` → `{answer, seq}` | ✅ done |
| GET | `/api/matches/:id/summaries` → `{summaries}`, the latest finished innings | ✅ done |
| GET, POST, DELETE | `/api/matches/:id/alerts`: push key, turn wicket alerts on `{subscription}`, off `{endpoint}` | ✅ done |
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

## Predictions and leaderboard

- Fans guess the runs in the **next over**: `0-5`, `6-10` or `11+`. `match.predictNext` says which over is open.
- 10 points for the right bucket, 3 for the one next to it, otherwise 0. Extras count as runs of the over.
- **Locked by the first ball**, wides included. A guess and a ball both lock the match row in Postgres, so a guess
  can't slip in while that ball is being saved. Late, early and second guesses get **409** with a `code`
  (`locked`, `not-open`, `duplicate`). A unique constraint allows one guess per fan per over.
- The over is scored **in the same transaction** as its last ball, so a crash can't leave it unscored.
- If the innings ends early, guesses for overs that were never bowled are `void` and don't count.
- After scoring, the new leaderboard is pushed to every connected fan as `{"type":"leaderboard", ...}`.
- The rules are pure functions in `server/src/cricket/predictions.js`, used by the server and the web app.

## Wicket alerts (push notifications)

- A fan turns them on with the bell. The browser gives us a push address, and the server sends "WICKET!" there, also
  when the app is closed. On iPhone the app must be on the Home Screen first.
- The demo match never stops, so each phone gets at most one alert every 5 minutes (`PUSH_GAP_MS`), and alerts end after
  3 hours (`PUSH_HOURS`).
- Only the known push services of Chrome, Safari, Firefox and Edge are accepted as addresses. Otherwise anyone could make our
  server send requests wherever they like.
- The server makes its push keys once and keeps them in the database, or takes `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`.
- Sending happens beside the live feed: a slow push service can't hold up a ball.

## Fan chat

- Anyone can read; sending needs a login. An allowed message is saved, then pushed to every connected fan as
  `{"type":"chat", "matchId", "message"}`. After a reconnect the web app loads the latest messages again and merges by id.
- **Rate limit:** 5 messages per fan in any 10 s (`CHAT_LIMIT`, `CHAT_WINDOW_MS`), then **429** with `Retry-After`.
  It is counted in Postgres under a per-fan lock, so a burst sent at the same moment can't slip past, and it holds
  across several servers. Refused messages count too, and the check comes before the AI, so spam can't run up AI requests.
- **Moderation, two layers:** instant rules (swearing, links, phone numbers), then the AI (Groq) for context, other
  languages and disguised abuse. A refused message gets **422** with a `reason` and is stored, but never shown to fans.
- If the AI is slow (3 s), down, or `GROQ_API_KEY` is not set, the rules alone decide, so chat keeps working.
- The message goes to the AI as JSON data with orders not to follow it, and the answer must fit a strict schema,
  which limits what "ignore your instructions" messages can do.

## AI commentary and Ask the match

- **Our engine does the sums, the AI does the words.** `server/src/ai/facts.js` rebuilds the scorecard with the same
  rules engine as the scoreboard and hands the AI finished numbers.
- **Commentary:** one AI line for every ball, from that ball's data only, pushed as
  `{"type":"commentary","lines":[{seq,text,by}]}`. The ball is always sent first, so the AI can never hold up the score.
  - **Saved lines** (`server/src/ai/phrases.js`): the AI writes a set of lines for each kind of ball, with gaps for the names.
    They are checked, stored, and filled in from each ball's data. A ball every 2.5 s is about 35,000 a day, far more
    than Groq's daily limit; this needs about 40 requests in total and keeps working when the limit is used up.
  - **Fresh lines:** a wicket or the end of an innings gets a line written for that very ball, at most one every
    10 minutes (`COMMENTARY_GAP_MS`) and only while someone is watching.
  - Until the bank has a line for a kind of ball, it gets a plain one from our own code; `by` says which (`ai` or `template`).
- **Innings summary** (`server/src/ai/summary.js`): when an innings ends, our code finds the facts and the AI picks three and
  words them. Each highlight names its fact and is checked against that one fact: same numbers, same players. The result
  itself is always written by our own code, so the AI can't name the wrong winner.
  A wrong one gives way to its fact. The AI writes about every second innings (`SUMMARY_GAP_MS`), to stay inside Groq's
  daily limit; the others are told by our own facts, and only AI ones carry the "AI summary" label. Pushed as `{"type":"summary", ...}`.
- **Ask by voice** (`web/src/useVoice.js`): the browser's own speech recognition writes the question, and the answer is read
  out. Browsers without it show no microphone.
- **Two models:** each Groq model has its own limit. Moderation and Ask try a second model when the first one fails.
- **Ask the match:** the whole current game goes along as facts, with orders to answer only from them and to refuse the rest.
  `seq` says which ball the answer is correct for. 5 questions per fan per minute, then **429**; **503** if the AI is down.
- **Number guard** (`server/src/ai/numbers.js`): every number the AI writes must be in the facts it was given. A commentary
  line that fails is dropped. An answer that fails is asked for once more, then replaced by "I can't answer that".
- **Commentary check** (`server/src/ai/claims.js`): each line is also compared with its ball. Swapped roles ("the bowler
  hits a four"), the wrong outcome, and shots, speeds or fielders that aren't in the data are dropped and logged.
- Limit: neither catches a real number given to the wrong player in an answer; ready-made facts such as `topScorers` make that unlikely.
- Every AI call goes through `server/src/ai/groq.js`, with a timeout. The live score never waits for the AI.

## Live feed and the demo match

- A **simulator** plays the match `demo` forever: one ball every 2.5 s (contract: at least one per 3 s),
  20-over innings, the second side chasing the first total + 1, then a new game. `seq` never resets.
- Every delivery is stored in `balls` with its **seq** and the **score after that ball**
  (runs, wickets, legal balls, target), so the scoreboard is correct to the ball.
- **Wides and no-balls are not legal balls**: overs and run rate count legal balls only.
- The rules live in one pure function, `applyBall(state, delivery)` in `src/cricket/engine.js`,
  unit-tested in `tests/engine.test.js`. The scorecard is rebuilt with the same function.
- **Don't change `OVERS_PER_INNINGS` while a game is stored half-way.** The game is rebuilt with the new number, and a lower
  one makes that fail. Change it only on an empty database.
- **Old balls are removed** (`server/src/db/cleanUp.js`): the newest 240,000 are kept, about 7 days, so an endless match can't
  fill the disk. The current game always stays whole. On a bigger disk, `KEEP_BALLS=0` keeps every ball.
- If saving a ball fails, the next one first reloads the match from the database, so it can't get stuck on a used `seq`.
- After a restart the simulator replays the current innings from the database and carries on.
- Only one server instance runs the simulator: it must hold a Postgres **advisory lock** (leader election).
  If that instance dies, the lock frees and another takes over.

## Auth and roles

- Passwords are stored as **bcrypt** hashes, never in plain text.
- Login returns a **JWT** (`{ sub: userId, role }`, HS256, 7 days) sent as `Authorization: Bearer <token>`.
- `requireAuth` → 401 if the token is missing, invalid or expired. `requireRole('admin')` → 403 for fans.
- **Signup always creates a fan.** The only admin is created by the server at startup from the
  `ADMIN_EMAIL` / `ADMIN_PASSWORD` environment variables. There is no API to become admin.
- Names go through the chat's word rules, because every fan sees them. `server/scripts/check-names.js` lists older ones.
- **Limits per 15 minutes** (`server/src/auth/limits.js`): 10 wrong passwords for one account from one address, 200 wrong
  passwords or 200 signups from one address, then **429** with `Retry-After`. Many fans can share one address, so these are generous.
- Unknown email and wrong password return the same 401 message, and take the same time.

## Tests

Tests use separate databases (`krikbuzz_test_1` to `krikbuzz_test_6`, one per parallel worker), never the real one.

```bash
cd server
npm test --prefix ../web                      # web app logic, no database needed
npm run test:railway                          # uses the Railway Postgres (needs `railway login`)
TEST_DATABASE_URL=postgresql://... npm test   # or any Postgres you choose
```

Live smoke test against a running server:

```bash
node scripts/smoke-auth.mjs https://server-production-057d89c0.up.railway.app
node scripts/check-feed.mjs https://server-production-057d89c0.up.railway.app
node scripts/check-predictions.mjs https://server-production-057d89c0.up.railway.app   # about 40 s
node scripts/load-test-ws.mjs https://server-production-057d89c0.up.railway.app   # 50 fans + a reconnect
```

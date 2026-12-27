# Architecture

Krikbuzz Live is one Node process and one Postgres database on Railway (Singapore, close to fans in India).
The process serves the React app, the API, the WebSocket hub and the ball simulator.

```mermaid
flowchart LR
  Fan["Fan's phone (React)"] -- "HTTP: login, predict, chat, ask" --> API[Express API]
  Fan <-- "WebSocket: every ball" --> Hub[WebSocket hub]
  Sim[Ball simulator] -- "1. save" --> DB[(Postgres)]
  Sim -- "2. announce" --> Bus[Event bus]
  Bus --> Hub
  Bus --> Com[AI commentary]
  API --> DB
  Bus --> Push[Wicket alerts]
  Push -- "WICKET!" --> Phones[Browsers' push services]
  Bus --> Sum[Innings summary]
  Sum --> Groq
  Hub -- "missed balls" --> DB
  API -- "chat, ask" --> Groq[Groq AI]
  Com --> Groq
```

## Data model

```mermaid
erDiagram
  users ||--o{ predictions : makes
  users ||--o{ chat_messages : writes
  users ||--o{ questions : asks
  matches ||--o{ balls : has
  matches ||--o{ predictions : has
  matches ||--o{ chat_messages : has
  matches ||--o{ questions : has
  matches ||--o{ summaries : has
  matches ||--o{ push_subscriptions : has
  balls ||--o| commentary : "gets one line"
```

| Table | Key | What matters |
| --- | --- | --- |
| `users` | `id`, unique `email` | bcrypt hash, role `fan` or `admin` |
| `matches` | `id` | Its row is the lock between guesses and balls |
| `balls` | (`match_id`, `seq`) | One delivery and the score after it; no `seq` is used twice |
| `predictions` | `id`, unique (match, user, innings, over) | One guess per fan per over; points are empty until the over ends |
| `chat_messages` | `id` | Also refused ones; only `visible` ones are shown |
| `questions` | `id` | Questions to the AI, for the limit per fan |
| `commentary` | (`match_id`, `seq`) | The AI's line for a ball |
| `summaries` | (`match_id`, `innings`) | A text and three highlights |
| `phrases` | unique (`kind`, `body`) | AI lines used again, with gaps for names |
| `push_subscriptions` | `endpoint` | Browsers that want wicket alerts, and until when |
| `server_values` | `name` | Values made once, such as the push keys |

The tables are made by the numbered files in `server/src/db/migrations/`, each run once.

## The life of a ball

1. Every 2.5 s the simulator invents a delivery. `applyBall()` in `server/src/cricket/engine.js` applies the rules:
   a pure function, so the same balls always give the same score.
2. The ball is saved with the next `seq` and the score after it. If it ends an over, that over's predictions are
   scored **in the same transaction**, so both happen or neither does.
3. Only then is it announced. The hub turns it into text once and sends it to every fan of that match.
4. The AI's line follows: one written earlier for this kind of ball, with the names filled in, or a fresh one for a
   wicket or the end of an innings. The score never waits for the AI.

The web app runs the same `engine.js` on the balls it receives, so its scorecard can't disagree with the server's.

## How a reconnecting fan gets the missed balls

The app remembers the `seq` of the last ball it has and reconnects with `/ws?matchId=demo&since=<seq>`.

- The hub keeps `lastSeq` for each fan and follows one rule: **only ever send ball `lastSeq + 1` next.**
- The fan joins the room first, then the hub reads every ball after `since` from Postgres and sends them in order.
  A ball bowled during that read is noticed and fetched before the fan goes live, so none is lost or repeated.
- Because a ball is saved before it is announced, any announced ball can be found in the database. If an
  announcement is ever missed, the hub sees the gap in `seq` and fills it the same way.
- Retries wait longer each time, with a random part, so fans who dropped together don't return together.

## How the AI is stopped from inventing stats

The AI writes words; our code does the sums.

1. **Finished facts.** `server/src/ai/facts.js` rebuilds the scorecard with the rules engine and gives the AI ready
   answers, such as the top scorers. It has nothing to calculate.
2. **Orders.** Answer only from the facts, and say so when they don't hold the answer. The fan's text is sent as JSON
   data, separate from the orders, so "ignore your instructions" is only a strange question.
3. **Number guard** (`numbers.js`). Every number the AI writes must be in the facts. A bad answer is asked for once
   more, then replaced by "I can't answer that". A bad commentary line is dropped.
4. **Commentary check** (`claims.js`). Each line is compared with its ball: who batted, who bowled, what happened. It was
   added after the live AI wrote "Senthil Raj hits a four" about the bowler.

What can still go wrong: an answer could give a real number to the wrong player, and a commentary line could use a
wrong description the check doesn't know.

## Predictions are fair

- Saving a guess takes a shared lock on the match row; saving a ball needs that lock alone. Whoever is second waits and
  then sees what the first one wrote, so no guess can slip in once the over has started.
- A unique constraint allows one guess per fan per over, even when a fan sends many at once.

## Chat

Rate limit first (5 per 10 s, counted in Postgres under a lock per fan), then our word rules, then the AI. Refused
messages get 422 and are never shown. If the AI is down, the rules decide alone.

## What breaks first at 100,000 fans

Today this runs as one process, and it has been tested live with 50 fans, not thousands. In the order I expect trouble:

1. **The hub.** One Node process sends each ball to every socket in one loop. At 100,000 fans that is 100,000 sends every
   2.5 s, about 40,000 a second plus leaderboard and chat, on one CPU core. Balls would arrive later than 1 s.
   *Fix:* many hub instances behind a load balancer, with Redis pub/sub carrying each ball to all of them.
   Only `server/src/events.js` needs to change; the `seq` rule already copes with a missed or repeated announcement.
2. **Everyone reconnecting at once** after a deploy or a network drop. Each fan's replay reads the database, and the pool
   has 10 connections. *Fix:* keep the current game's balls in memory (or Redis) and replay from there.
3. **After every over,** each logged-in fan asks for their own points. *Fix:* send the points over the WebSocket.
4. **Chat.** Every message goes to everyone, so its cost grows with fans times messages. *Fix:* smaller rooms, and sending
   messages in batches.
5. **The AI's limits.** Commentary costs almost nothing, but Ask and moderation grow with fans.
   *Fix:* a larger plan, and reusing answers to the same question for the same ball.

Only one instance may run the simulator. It holds a Postgres advisory lock, and if it dies another takes over.

## Choices and what they cost

| Choice | Why | Cost |
| --- | --- | --- |
| One process | Simple to run and to reason about | Can't grow past one core until Redis is added |
| Postgres for limits and locks | No extra service, and correct across instances | Slower than Redis under heavy load |
| Commentary mostly from lines the AI wrote earlier | One request per ball used up Groq's daily limit in 20 minutes | Less specific than a fresh line, and lines come back over time |
| Balls older than about 7 days are removed | The match adds 12 MB a day and the disk is small | Old games can't be looked up |
| Plain `ws`, not Socket.IO | The contract is plain JSON messages | We wrote the reconnect logic ourselves |

## Tests

Server tests run against a real Postgres and cover the rules, locking, scoring, replay, limits, moderation and the AI
guards (Groq is replaced by a stand-in). `scripts/` holds checks for the live link, including 50 fans and a reconnect.

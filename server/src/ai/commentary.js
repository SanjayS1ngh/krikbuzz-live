import { config } from '../config.js';
import { chaseText, eventText, teamName } from '../cricket/words.js';
import { saveCommentary } from '../db/ai.js';
import { bus } from '../events.js';
import { wrongClaim } from './claims.js';
import { aiReady, askGroq } from './groq.js';

// One line of AI commentary for every ball, from that ball's data only.
//
// The ball goes out to fans at once; its line follows a few seconds later, so a
// slow AI never holds up the score. Balls wait in a short queue and one request
// writes a line for each of them (see commentaryGapMs). A ball whose line is late,
// missing or wrong keeps the plain line made from its data.
//
// Nobody watching: no requests. An endless match would use up a day's allowance.
// Only the server running the simulator announces balls, so each is written once.

const QUEUE = 12; // balls; if the AI falls further behind, the oldest are skipped
const REST_MS = 60_000; // after a failure, leave the AI alone for a while

const ORDERS = `You are a lively cricket commentator. The user turn is JSON: "balls", in the order they were bowled.
Write one sentence for every ball, at most 100 characters, and return it with the seq of that ball.
"event" says exactly what happened and who did it. Keep the roles: the batter hits and scores, the bowler bowls.
Say what the event means or how it feels. The score is already on screen, so mention it only for a wicket or when the innings ended.
You don't know the kind of shot, the speed or type of delivery, where the ball went, any fielder or the crowd, so never mention them.
Every number you write must be in that ball's facts. You don't know a player's total either. Use natural English (takes two, not twos) and vary the wording. No emoji, hashtags or quotation marks.
Good: "Shah goes big! Six runs in one blow." "Khan keeps Shah quiet, nothing from that one." "Gone! Khan gets his man and Shah has to walk."
Bad: "Khan hits a six" (Khan is the bowler). "Shah scoops it to fine leg" (invented).`;

const FORMAT = {
  type: 'json_schema',
  json_schema: {
    name: 'commentary',
    strict: true,
    schema: {
      type: 'object',
      properties: {
        lines: {
          type: 'array',
          items: {
            type: 'object',
            properties: { seq: { type: 'integer' }, text: { type: 'string' } },
            required: ['seq', 'text'],
            additionalProperties: false,
          },
        },
      },
      required: ['lines'],
      additionalProperties: false,
    },
  },
};

export function startCommentary({ watching }) {
  const queues = new Map(); // matchId -> balls still without a line
  let nextAt = 0; // when the AI may be asked again
  let busy = false;

  async function onBall(ball) {
    const queue = [...(queues.get(ball.matchId) ?? []), ball].slice(-QUEUE);
    queues.set(ball.matchId, queue);
    if (busy || Date.now() < nextAt || !aiReady() || !watching(ball.matchId)) return;

    busy = true;
    nextAt = Date.now() + config.commentaryGapMs;
    queues.delete(ball.matchId);
    try {
      const lines = await writeLines(queue);
      if (lines.length === 0) return;
      await saveCommentary(ball.matchId, lines);
      bus.emit('broadcast', {
        type: 'commentary', matchId: ball.matchId, lines: lines.map((l) => ({ ...l, by: 'ai' })),
      });
    } catch (err) {
      nextAt = Date.now() + REST_MS;
      console.error('AI commentary failed:', err.message); // the match goes on without it
    } finally {
      busy = false;
    }
  }
  bus.on('ball', onBall);
  return () => bus.off('ball', onBall);
}

async function writeLines(balls) {
  const known = new Map(balls.map((ball) => [ball.seq, { ball, facts: ballFacts(ball) }]));
  const reply = JSON.parse(await askGroq({
    model: config.commentaryModel, system: ORDERS, data: { balls: [...known.values()].map((k) => k.facts) }, format: FORMAT,
    maxTokens: 2000, timeoutMs: 10_000, temperature: 0.6,
  }));
  const lines = new Map(); // by seq, so a ball can't get two
  for (const { seq, text } of reply.lines) {
    if (!known.has(seq) || !text.trim() || text.length > 200) continue;
    const { ball, facts } = known.get(seq);
    const wrong = wrongClaim(text, ball, facts);
    if (wrong) console.warn(`AI commentary line dropped (${wrong}): ${text}`);
    else lines.set(seq, { seq, text: text.trim() });
  }
  return [...lines.values()];
}

export function ballFacts(ball) {
  return {
    seq: ball.seq,
    event: eventText(ball),
    batter: ball.batter,
    bowler: ball.bowler,
    score: `${teamName(ball.battingTeam)} ${ball.score.runs}/${ball.score.wickets} after ${ball.score.overs} overs`,
    ...(ball.score.target !== null && { chase: chaseText(ball, config.oversPerInnings) }),
    ...(ball.inningsComplete && { inningsEnded: true }),
  };
}

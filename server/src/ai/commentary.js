import { config } from '../config.js';
import { ballNumber, ballOutcome, chaseText, teamName } from '../cricket/words.js';
import { saveCommentary } from '../db/ai.js';
import { bus } from '../events.js';
import { aiReady, askGroq } from './groq.js';
import { inventedNumbers } from './numbers.js';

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
Write one sentence for every ball, at most 120 characters, and return it with the seq of that ball.
Use only that ball's facts. Every number you write must appear in them. Don't invent fielders, shots, places on the ground, records or the crowd.
Vary the wording from ball to ball. No emoji, hashtags or quotation marks.`;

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
  const facts = new Map(balls.map((b) => [b.seq, ballFacts(b)]));
  const reply = JSON.parse(await askGroq({
    model: config.commentaryModel, system: ORDERS, data: { balls: [...facts.values()] }, format: FORMAT,
    maxTokens: 2000, timeoutMs: 10_000, temperature: 0.8,
  }));
  const lines = new Map(); // by seq, so a ball can't get two
  for (const { seq, text } of reply.lines) {
    const good = facts.has(seq) && text.trim() && text.length <= 200 && inventedNumbers(text, facts.get(seq)).length === 0;
    if (good) lines.set(seq, { seq, text: text.trim() });
  }
  return [...lines.values()];
}

function ballFacts(ball) {
  return {
    seq: ball.seq,
    over: ball.over,
    ball: ballNumber(ball),
    bowler: ball.bowler,
    batter: ball.batter,
    result: ballOutcome(ball),
    score: `${teamName(ball.battingTeam)} ${ball.score.runs}/${ball.score.wickets}`,
    chase: chaseText(ball, config.oversPerInnings),
    inningsEnded: ball.inningsComplete,
  };
}

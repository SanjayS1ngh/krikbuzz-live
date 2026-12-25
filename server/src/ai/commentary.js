import { config } from '../config.js';
import { saveCommentary } from '../db/ai.js';
import { bus } from '../events.js';
import { ballFacts, wrongClaim } from './claims.js';
import { aiReady, askGroq } from './groq.js';
import { createPhraseBank } from './phrases.js';

// One line of AI commentary for every ball, from that ball's data only.
//
//   Every ball     a line the AI wrote earlier for this kind of ball, with the names filled in
//                  (phrases.js). It needs no request, so it comes at once and never runs out.
//   Big moments    a wicket or the end of an innings gets a line written for that very ball,
//                  if someone is watching and the last one was commentaryGapMs ago.
//
// The ball itself always goes out first: a slow AI can only delay its own line, never the score.
// Only the server running the simulator announces balls, so each line is written once.

const REST_MS = 5 * 60_000; // after a failure, leave the AI alone for a while

const ORDERS = `You are a lively cricket commentator. The user turn is JSON: the facts of one ball.
Write one sentence about it, at most 100 characters.
"event" says exactly what happened and who did it. Keep the roles: the batter hits and scores, the bowler bowls.
Say what the event means or how it feels. The score is already on screen, so mention it only for a wicket or when the innings ended.
You don't know the kind of shot, the speed or type of delivery, where the ball went, any fielder or the crowd, so never mention them.
Every number you write must be in the facts. You don't know a player's total either. Use natural English (takes two, not twos). Plain text, no emoji, hashtags or quotation marks.
Good: "Shah goes big! Six runs in one blow." "Khan keeps Shah quiet, nothing from that one." "Gone! Khan gets his man and Shah has to walk."
Bad: "Khan hits a six" (Khan is the bowler). "Shah scoops it to fine leg" (invented).`;

export function startCommentary({ watching }) {
  const bank = createPhraseBank();
  let nextFreshAt = 0;

  async function onBall(ball) {
    try {
      const line = await freshLine(ball) ?? await bank.lineFor(ball);
      if (line) {
        await saveCommentary(ball.matchId, ball.seq, line);
        bus.emit('broadcast', { type: 'commentary', matchId: ball.matchId, lines: [{ seq: ball.seq, text: line, by: 'ai' }] });
      }
      await bank.stock();
    } catch (err) {
      console.error('Commentary failed:', err.message); // the match goes on without it
    }
  }

  // null = use the bank
  async function freshLine(ball) {
    const big = ball.wicket || ball.inningsComplete;
    if (!big || !aiReady() || Date.now() < nextFreshAt || !watching(ball.matchId)) return null;
    nextFreshAt = Date.now() + config.commentaryGapMs;
    try {
      const facts = ballFacts(ball);
      const text = await askGroq({
        models: config.commentaryModels, system: ORDERS, data: facts, maxTokens: 600, timeoutMs: 6000, temperature: 0.6,
      });
      const wrong = text.length > 200 ? 'too long' : wrongClaim(text, ball, facts);
      if (!wrong) return text;
      console.warn(`AI commentary line dropped (${wrong}): ${text}`);
    } catch (err) {
      nextFreshAt = Date.now() + REST_MS;
      console.error('Fresh AI line failed:', err.message);
    }
    return null;
  }

  bus.on('ball', onBall);
  return () => bus.off('ball', onBall);
}

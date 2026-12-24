import { config } from '../config.js';
import { plural, teamName } from '../cricket/words.js';
import { saveCommentary } from '../db/ai.js';
import { bus } from '../events.js';
import { overFacts } from './facts.js';
import { aiReady, askGroq } from './groq.js';

// Writes one line after every over, and pushes it to the fans.
//
// The AI writes it only when someone is watching, and at most once per
// commentaryGapMs: an endless match would use up a day's AI requests in minutes.
// Every other over, and whenever the AI fails, gets a plain line from the numbers.
// Only the server running the simulator announces balls, so each over is written once.

const ORDERS = `You are a lively cricket commentator. The user turn holds the facts of the over that just ended, as JSON.
Write one or two short sentences, at most 200 characters, about what mattered in this over and what it means for the match.
Use only these facts. Every number you write must appear in them. Don't invent fielders, shots, places on the ground or the crowd.
Plain text only: no emoji, no hashtags, no quotation marks.`;

export function startCommentary({ watching }) {
  let lastAi = -Infinity;

  async function onBall(ball) {
    const overDone = (ball.legal && ball.ballInOver === 6) || ball.inningsComplete;
    if (!overDone) return;
    try {
      const facts = await overFacts(ball);
      let line = null;
      if (aiReady() && watching(ball.matchId) && Date.now() - lastAi >= config.commentaryGapMs) {
        lastAi = Date.now(); // also after a failure: a struggling AI gets a rest
        line = await writeWithAi(facts);
      }
      const saved = await saveCommentary(ball.matchId, {
        innings: ball.innings, over: ball.over, text: line ?? plainLine(facts, ball), by: line ? 'ai' : 'template',
      });
      if (saved) bus.emit('broadcast', { type: 'commentary', matchId: ball.matchId, commentary: saved });
    } catch (err) {
      console.error('Commentary failed:', err.message); // the match goes on without it
    }
  }
  bus.on('ball', onBall);
  return () => bus.off('ball', onBall);
}

async function writeWithAi(facts) {
  try {
    const text = await askGroq({
      model: config.commentaryModel, system: ORDERS, data: facts, maxTokens: 600, timeoutMs: 8000, temperature: 0.8,
    });
    if (text.length > 300) throw new Error('too long');
    if (!numbersMatch(text, facts)) throw new Error(`a number that is not in the facts: ${text}`);
    return text;
  } catch (err) {
    console.error('AI commentary not used:', err.message);
    return null;
  }
}

// Catches invented figures: every number in the text must be in the facts.
export function numbersMatch(text, facts) {
  const numbers = (s) => s.match(/\d+(?:\.\d+)?/g) ?? [];
  const known = new Set(numbers(JSON.stringify(facts)));
  return numbers(text).every((n) => known.has(n));
}

export function plainLine(facts, ball) {
  const { runsInOver: runs, wicketsInOver: wickets, bowler } = facts;
  const what = runs === 0 && wickets === 0 ? `${bowler} gives nothing away.`
    : `${plural(runs, 'run')}${wickets ? ` and ${plural(wickets, 'wicket')}` : ''} from ${bowler}'s over.`;
  const next = ball.score.target === null
    ? `${teamName(ball.battingTeam)} are ${ball.score.runs}/${ball.score.wickets}.`
    : `${facts.chase}.`;
  return `${what} ${next}`;
}

import { config } from '../config.js';
import { TEAMS } from '../cricket/teams.js';
import { chaseText, plural, teamName } from '../cricket/words.js';
import { inningsBalls, publicBall } from '../db/balls.js';
import { saveSummary } from '../db/summaries.js';
import { bus } from '../events.js';
import { inningsFacts } from './facts.js';
import { aiReady, askGroq } from './groq.js';
import { inventedNumbers } from './numbers.js';

// When an innings ends: a short summary and three highlights.
//
// Our code finds the facts, each one a true sentence. The AI picks three and tells them
// well. Every highlight says which fact it is about, so it can be checked against that
// one fact: the same numbers, the same players. The result is always told by our own code,
// so the AI can't name the wrong winner. If anything is wrong, or the AI can't
// be reached, the facts themselves are the summary.

const QUIET_GAP_MS = 60 * 60_000; // with nobody watching, one AI summary an hour is enough

const ORDERS = `You write for a cricket app. The user turn is JSON about an innings that just ended: "result" and a numbered list of "facts".
The app already shows the result. Never say or hint who won or lost, or how the chase went, and don't repeat the total.
Write "summary": one short sentence, at most 150 characters, on who and what stood out in the innings, from the facts.
Write "highlights": the three most interesting facts, each as one lively sentence of at most 110 characters, with the "fact" number it is about.
Use only what is written there. Copy names and numbers exactly, numbers as digits, and don't work out new ones.
Never mention shots, places on the ground, fielders, the crowd, records or feelings. Natural English, plain text, no emoji.`;

const FORMAT = {
  type: 'json_schema',
  json_schema: {
    name: 'innings_summary',
    strict: true,
    schema: {
      type: 'object',
      properties: {
        summary: { type: 'string' },
        highlights: {
          type: 'array',
          items: {
            type: 'object',
            properties: { fact: { type: 'integer' }, text: { type: 'string' } },
            required: ['fact', 'text'],
            additionalProperties: false,
          },
        },
      },
      required: ['summary', 'highlights'],
      additionalProperties: false,
    },
  },
};

export function startSummaries({ watching }) {
  let lastAi = -Infinity;

  async function onBall(ball) {
    if (!ball.inningsComplete) return;
    try {
      const story = inningsStory(await inningsBalls(ball.matchId, ball.innings));
      let summary = null;
      // The match never ends and Groq's daily limit does, so not every innings can have one.
      const gap = watching(ball.matchId) ? config.summaryGapMs : QUIET_GAP_MS;
      if (aiReady() && Date.now() - lastAi >= gap) {
        lastAi = Date.now();
        summary = await writeWithAi(story);
      }
      const saved = await saveSummary(ball.matchId, ball.innings, summary ?? plainSummary(story));
      if (saved) bus.emit('broadcast', { type: 'summary', matchId: ball.matchId, summary: saved });
    } catch (err) {
      console.error('Innings summary failed:', err.message); // the match goes on without it
    }
  }
  bus.on('ball', onBall);
  return () => bus.off('ball', onBall);
}

// { result, facts }: true sentences, worked out by our own code.
export function inningsStory(rows) {
  const f = inningsFacts(rows);
  const balls = rows.map(publicBall);
  const last = balls.at(-1);
  const list = (names) => names.join(', ').replace(/, ([^,]*)$/, ' and $1');
  const facts = [];

  const top = f.batters.filter((b) => f.topScorers.names.includes(b.name));
  if (top.length === 1) {
    const [b] = top;
    facts.push(`${b.name} top-scored with ${b.runs} off ${plural(b.balls, 'ball')}${b.fours + b.sixes ? `, with ${boundaries(b)}` : ''}`);
  } else if (top.length > 1) facts.push(`${list(top.map((b) => b.name))} shared the top score of ${f.topScorers.figure}`);

  const best = f.bowlers.filter((b) => f.mostWickets.names.includes(b.name));
  if (best.length === 1) facts.push(`${best[0].name} was the best bowler, with ${plural(best[0].wickets, 'wicket')} for ${plural(best[0].runs, 'run')} in ${best[0].overs} overs`);
  else if (best.length > 1) facts.push(`${list(best.map((b) => b.name))} took ${plural(f.mostWickets.figure, 'wicket')} each`);

  const most = Math.max(...f.runsPerOver);
  const over = f.runsPerOver.indexOf(most) + 1;
  facts.push(`Over ${over} was the biggest, with ${plural(most, 'run')} off ${balls.find((b) => b.over === over).bowler}`);
  facts.push(`${f.batting} hit ${boundaries(f) || 'no boundaries'} in the innings`);

  const total = `${f.batting} made ${f.total}`;
  const end = chaseText(last, config.oversPerInnings);
  const result = end ? `${total}. ${end}` : `${total}. ${f.bowling} need ${last.score.runs + 1} to win`;
  return { result, facts };
}

// "3 fours and 1 six", without the ones there were none of.
const boundaries = ({ fours, sixes }) => [
  fours && plural(fours, 'four'), sixes && `${sixes} ${sixes === 1 ? 'six' : 'sixes'}`,
].filter(Boolean).join(' and ');

export const plainSummary = ({ result, facts }) => ({ text: `${result}.`, highlights: facts.slice(0, 3).map((f) => `${f}.`), by: 'template' });

async function writeWithAi(story) {
  try {
    const { result, facts } = story;
    const reply = JSON.parse(await askGroq({
      models: config.summaryModels, system: ORDERS, data: { result, facts: facts.map((text, i) => ({ fact: i + 1, text })) },
      format: FORMAT, maxTokens: 1200, timeoutMs: 12_000, temperature: 0.5,
    }));
    return checkedSummary(reply, story);
  } catch (err) {
    console.error('AI summary not used:', err.message);
    return null;
  }
}

// Words that tell a result. A list of what the AI may not say is short and safe; working out
// whether "Chennai took the win" is true is neither.
const OUTCOME = /\b(?:won|wins?|winning|winners?|beat(?:en|s)?|victor\w*|triumph\w*|los[et]s?|loss|losing|defeat\w*|short|fail\w*|miss(?:ed|ing)?|reach(?:ed|ing)?|chas(?:e[ds]?|ing)|successful\w*|defend(?:ed|ing)?|collaps\w*|comfortabl\w*)\b/i;
const NO_RESULT = /\bneed(?:s|ed|ing)? \d+(?: more)?(?: runs?)? to win\b|\blos(?:t|ing) (?:\d+|an?|the|their) wickets?\b/gi; // these only sound like one
const PLAYERS = Object.values(TEAMS).flatMap((t) => t.players);

// Keeps the AI's sentences that are true. A wrong one gives way to the plain fact, so one
// slip doesn't cost the whole summary. Too little left: null, and the facts are used.
export function checkedSummary({ summary, highlights }, story) {
  const { result, facts } = story;
  const kept = [];
  const used = new Set();
  let good = 0;
  for (const { fact, text } of highlights) {
    const source = facts[fact - 1];
    if (!source || used.has(fact) || kept.length === 3) continue;
    used.add(fact);
    const problem = wrongSentence(text, source, 180);
    if (problem) console.warn(`AI highlight replaced by its fact (${problem}): ${text}`);
    else good++;
    kept.push(problem ? `${source}.` : text.trim());
  }
  for (let i = 0; i < facts.length && kept.length < 3; i++) if (!used.has(i + 1)) kept.push(`${facts[i]}.`);
  const problem = wrongSentence(summary, [result, ...facts].join('\n'), 200);
  if (problem) console.warn(`AI summary sentence left out (${problem}): ${summary}`);
  if (good < 2) return null;
  return { text: problem ? `${result}.` : `${result}. ${summary.trim()}`, highlights: kept, by: 'ai' };
}

// What is wrong with one sentence, compared with the text it comes from, or null.
export function wrongSentence(text, source, longest) {
  if (!text.trim() || text.length > longest) return 'missing or too long';
  const [number] = inventedNumbers(text, source);
  if (number !== undefined) return `the number ${number}`;
  const stranger = PLAYERS.find((p) => mentions(text, p) && !source.includes(p));
  if (stranger) return `${stranger} is not in it`;
  return OUTCOME.test(text.replace(NO_RESULT, '')) ? 'the result is told by our own code' : null;
}

const mentions = (text, player) => [player, ...player.split(' ')].some((name) => new RegExp(`\\b${name}\\b`).test(text));

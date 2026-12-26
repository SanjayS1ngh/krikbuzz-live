import { config } from '../config.js';
import { eventText } from '../cricket/words.js';
import { loadPhrases, savePhrases } from '../db/ai.js';
import { ballFacts, wrongClaim } from './claims.js';
import { aiReady, askGroq } from './groq.js';

// The phrase bank: commentary for every ball without an AI request for every ball.
//
// A ball every 2.5 s is about 35,000 a day, far more than Groq's daily limit. So the AI
// writes a set of lines for each kind of ball, with gaps for the names. They are checked,
// kept in the database, and each ball fills one in from its own data. After about 40
// requests, ever, the bank is full and commentary no longer depends on the AI being up.

const RUNS = { 0: 'dot', 1: 'one', 2: 'two', 3: 'three', 4: 'four', 6: 'six' };
const kindOf = (ball) => ball.wicket ?? ball.extraType ?? RUNS[ball.runsBat];

const WANTED = { // lines per kind: more for the balls that come up most
  dot: 60, one: 60, two: 30, three: 20, four: 40, six: 30, bowled: 20, caught: 20, lbw: 20, stumped: 20,
  wide: 24, noball: 20, bye: 20, legbye: 20,
};
const MAX_TRIES = 8; // per kind, so a kind whose lines keep failing the check can't ask forever
const STOCK_GAP_MS = 15_000;
const REST_MS = 10 * 60_000; // after a failure

// A made-up ball of one kind, for the prompt and for checking the lines.
function sampleBall(kind, names) {
  const wicket = ['bowled', 'caught', 'lbw', 'stumped'].includes(kind) ? kind : null;
  const extraType = ['wide', 'noball', 'bye', 'legbye'].includes(kind) ? kind : null;
  const runsBat = Number(Object.keys(RUNS).find((r) => RUNS[r] === kind) ?? 0);
  return {
    seq: 0, battingTeam: 'MUM', ...names, runsBat, extraType, extras: extraType ? 1 : 0, wicket,
    inningsComplete: false, score: { runs: 0, wickets: 0, overs: '0.0', target: null },
  };
}

const ORDERS = `You are a lively cricket commentator writing lines that will be reused many times.
The user turn is JSON: "event" is one kind of ball, "count" is how many different lines to write for it.
Write {batter} and {bowler}, in curly brackets, where the names go. Use at least one of them in every line. The batter hits and scores, the bowler bowls.
A line must be true for EVERY ball of this kind, so say only what the event says and how it feels.
Never mention the shot, the speed or type of delivery, where the ball went, fielders, the crowd, the score, the over, earlier balls, or what comes next. No "again", "another" or "still".
No digits. One natural English sentence each, at most 90 characters. No emoji or quotation marks. Make them really different from each other.`;

const FORMAT = {
  type: 'json_schema',
  json_schema: {
    name: 'lines',
    strict: true,
    schema: {
      type: 'object',
      properties: { lines: { type: 'array', items: { type: 'string' } } },
      required: ['lines'],
      additionalProperties: false,
    },
  },
};

// Would not be true for every ball of a kind, or isn't in the data.
const NOT_ALWAYS_TRUE = new RegExp(`\\b(?:${[
  'again', 'another', 'still', 'first', 'last', 'next', 'previous', 'second', 'third', 'consecutive', 'back-to-back', 'more', 'over', 'overs',
  'innings', 'match', 'game', 'chase', 'target', 'total', 'score', 'scoreboard', 'tally', 'lead', 'century', 'fifty', 'partnership', 'today',
  '(?:block|defend|miss|beat|push|tap|steer|nudge|clip|punch|tuck|guide|poke|dab)(?:s|es|ed|ped|ing|en)?', 'leaves it', 'rope', 'air',
].join('|')})\\b`, 'i');
const COUNTS = { two: 'two', three: 'three', five: null, seven: null, eight: null, nine: null, ten: null };

const fill = (text, ball) => text.replaceAll('{batter}', ball.batter).replaceAll('{bowler}', ball.bowler);

export function goodPhrase(text, kind) {
  if (typeof text !== 'string' || text.length > 120 || !/\{(?:batter|bowler)\}/.test(text)) return false;
  if (/[{}]/.test(fill(text, { batter: '', bowler: '' })) || /\d/.test(text) || NOT_ALWAYS_TRUE.test(text)) return false;
  for (const [word, only] of Object.entries(COUNTS)) {
    if (kind !== only && new RegExp(`\\b${word}\\b`, 'i').test(text)) return false;
  }
  const ball = sampleBall(kind, { batter: 'Nikhil Joshi', bowler: 'Senthil Raj' });
  return wrongClaim(fill(text, ball), ball, ballFacts(ball)) === null;
}

export function createPhraseBank() {
  let bank = null; // kind -> lines
  let loading = null;
  const recent = new Map(); // kind -> lines used lately, so they don't repeat too soon
  const tries = {};
  let nextAt = 0;
  let busy = false;

  // Loaded once. Everyone who asks while it loads waits for the same answer, and
  // `bank` is only set when it is complete, so nobody sees it half empty.
  function load() {
    loading ??= loadPhrases().then((rows) => {
      const lines = Object.fromEntries(Object.keys(WANTED).map((kind) => [kind, []]));
      for (const { kind, body } of rows) lines[kind]?.push(body);
      bank = lines;
    }).catch((err) => {
      loading = null; // try again next time
      throw err;
    });
    return loading;
  }

  return {
    // A line for this ball, or null if there are none of its kind yet.
    async lineFor(ball) {
      await load();
      const kind = kindOf(ball);
      const lines = bank[kind] ?? [];
      if (lines.length === 0) return null;
      const used = (recent.get(kind) ?? []).slice(-Math.floor(lines.length / 2));
      const free = lines.filter((l) => !used.includes(l));
      const line = free[Math.floor(Math.random() * free.length)];
      recent.set(kind, [...used, line]);
      return fill(line, ball);
    },

    // Asks the AI for more lines of the emptiest kind, if any are needed.
    async stock() {
      if (busy || !aiReady() || Date.now() < nextAt) return;
      busy = true;
      nextAt = Date.now() + STOCK_GAP_MS;
      try {
        await load();
        const [kind] = Object.keys(WANTED)
          .filter((k) => bank[k].length < WANTED[k] && (tries[k] ?? 0) < MAX_TRIES)
          .sort((a, b) => bank[a].length / WANTED[a] - bank[b].length / WANTED[b]);
        if (!kind) return;
        tries[kind] = (tries[kind] ?? 0) + 1;
        const event = eventText(sampleBall(kind, { batter: '{batter}', bowler: '{bowler}' }));
        const reply = JSON.parse(await askGroq({
          models: config.phraseModels, system: ORDERS, data: { event, count: 15 }, format: FORMAT,
          maxTokens: 2000, timeoutMs: 20_000, temperature: 0.9,
        }));
        const good = [...new Set(reply.lines.map((l) => String(l).trim()))].filter((l) => goodPhrase(l, kind) && !bank[kind].includes(l));
        await savePhrases(kind, good);
        bank[kind].push(...good);
        console.log(`Phrase bank: ${good.length} of ${reply.lines.length} new lines kept for "${kind}"`);
      } catch (err) {
        nextAt = Date.now() + REST_MS;
        console.error('Phrase bank not filled:', err.message);
      } finally {
        busy = false;
      }
    },
  };
}

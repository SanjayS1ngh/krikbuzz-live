import { config } from '../config.js';
import { chaseText, eventText, teamName } from '../cricket/words.js';
import { inventedNumbers } from './numbers.js';

// Checks one line of AI commentary against the ball it describes. The number guard
// can't see "the bowler hits a four", so this looks for the mistakes the AI really made.
// Strict on purpose: a good line lost costs little, a wrong one shown costs trust.

const BATTING = 'hits?|smash(?:es)?|scor(?:es?|ing)|adds?|slams?|launch(?:es)?|drives?|whacks?|nudges?|runs?|smacks?|clears?|finds? the boundary';
const BOWLING = 'bowls?|delivers?|concedes?|sends? down';

// Things the ball data says nothing about.
const NOT_IN_DATA = new RegExp(`\\b(?:${[
  'scoop', 'pull', 'hook', 'sweep', 'cut', 'flick', 'drive', 'glance', 'loft', 'edge', 'yorker', 'bouncer', 'googly', 'doosra',
].map((w) => `${w}(?:s|ed|d|ped|ting|ing|ping)?`).join('|')}|drove|swept|quick|fast|slow(?:er)?|spin(?:s|ning)?|swing(?:s|ing)?|full toss|short ball|length|covers?|mid-?(?:on|off|wicket)|point|third man|fine leg|square leg|long-?(?:on|off)|slips?|keeper|fielders?|zero|duck|crowd|fans?|stadium|stands?|career|record)\\b`, 'i');

// Returns what is wrong with the line, or null.
export function wrongClaim(text, ball, facts) {
  const invented = inventedNumbers(text, facts);
  if (invented.length > 0) return `number ${invented[0]}`;
  if (does(ball.bowler, BATTING, text)) return 'the bowler is batting';
  if (does(ball.batter, BOWLING, text)) return 'the batter is bowling';
  if (/\b(?:six|sixes|maximum)\b/i.test(text) && !facts.event.includes('SIX') && !facts.event.includes('6')) return 'not a six';
  if (/\b(?:four|fours|boundary)\b/i.test(text) && ball.runsBat !== 4 && !(ball.runsBat === 6 && /boundary/i.test(text))) return 'not a four';
  if (/\b(?:out|wickets?|dismiss(?:es|ed|al)?|departs?)\b/i.test(text) && !ball.wicket) return 'not a wicket';
  if (/\b(?:finish(?:es|ed)?|innings ends?|final|wins?|won|victory)\b/i.test(text) && !ball.inningsComplete) return 'the innings is not over';
  return NOT_IN_DATA.exec(text)?.[0].toLowerCase() ?? null;
}

// Is this player (full name, first name or surname) the one doing it? "Raj again hits ..."
function does(player, verbs, text) {
  const names = [player, ...player.split(' ')].join('|');
  return new RegExp(`\\b(?:${names}),?\\s+(?:(?:again|then|now|just|quickly|calmly)\\s+)?(?:${verbs})\\b`, 'i').test(text);
}

// What the AI is told about one ball.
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

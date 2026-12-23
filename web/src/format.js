import { TEAMS } from '../../server/src/cricket/teams.js';

// Turning balls into words and symbols.

export const teamName = (code) => TEAMS[code]?.name ?? code;
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const EXTRA_LABEL = { wide: 'wd', noball: 'nb', bye: 'b', legbye: 'lb' };
const EXTRA_NAME = { wide: 'wide', noball: 'no-ball', bye: 'bye', legbye: 'leg bye' };
const WICKET_TEXT = { bowled: 'bowled', caught: 'caught', lbw: 'lbw', stumped: 'stumped' };

// The short symbol a scorer would write, and which style it gets.
export function ballSymbol(ball) {
  if (ball.wicket) return { text: 'W', kind: 'wicket' };
  if (ball.extraType) {
    const runs = ball.runsBat + ball.extras;
    return { text: `${runs > 1 ? runs : ''}${EXTRA_LABEL[ball.extraType]}`, kind: 'extra' };
  }
  if (ball.runsBat === 6) return { text: '6', kind: 'six' };
  if (ball.runsBat === 4) return { text: '4', kind: 'four' };
  if (ball.runsBat === 0) return { text: '•', kind: 'dot' };
  return { text: String(ball.runsBat), kind: 'run' };
}

export function ballOutcome(ball) {
  if (ball.wicket) return `OUT! ${ball.dismissed} ${WICKET_TEXT[ball.wicket]}`;
  if (ball.extraType) {
    const bat = ball.runsBat ? ` and ${plural(ball.runsBat, 'run')}` : '';
    return ball.extras > 1 ? `${ball.extras} ${EXTRA_NAME[ball.extraType]}s${bat}` : `${capital(EXTRA_NAME[ball.extraType])}${bat}`;
  }
  if (ball.runsBat === 6) return 'SIX';
  if (ball.runsBat === 4) return 'FOUR';
  return ball.runsBat === 0 ? 'No run' : plural(ball.runsBat, 'run');
}

// The position of a ball as fans say it: "8.3" is the third ball after 8 overs.
// A wide or no-ball carries the number of the ball about to be bowled again.
export function ballNumber(ball) {
  return `${ball.over - 1}.${ball.legal ? ball.ballInOver : ball.ballInOver + 1}`;
}

// The line under the score: what the chasing side needs, or how it ended.
export function chaseText(ball, oversPerInnings) {
  const { target, runs, wickets, overs } = ball.score;
  if (target === null) return null;
  if (ball.inningsComplete) {
    if (runs >= target) return `${teamName(ball.battingTeam)} won by ${plural(10 - wickets, 'wicket')}`;
    if (runs === target - 1) return 'Match tied';
    return `${teamName(ball.bowlingTeam)} won by ${plural(target - 1 - runs, 'run')}`;
  }
  const [o, b] = overs.split('.').map(Number);
  const left = oversPerInnings * 6 - (o * 6 + b);
  const need = target - runs;
  return `Need ${plural(need, 'run')} from ${plural(left, 'ball')} (${((need * 6) / left).toFixed(2)} an over)`;
}

// What a screen reader says out loud. Only the big moments: a ball every 2.5
// seconds would talk over everything else.
export function announcement(ball, oversPerInnings) {
  const score = `${ball.battingTeam} ${ball.score.runs} for ${ball.score.wickets}`;
  const result = ball.inningsComplete ? chaseText(ball, oversPerInnings) ?? 'End of innings' : '';
  if (result) return `${ballOutcome(ball)}. ${result}. ${score}.`;
  if (ball.wicket || ball.runsBat >= 4) return `${ballOutcome(ball)}. ${score}.`;
  return null;
}

function capital(s) {
  return s[0].toUpperCase() + s.slice(1);
}

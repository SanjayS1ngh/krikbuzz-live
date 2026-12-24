import { ballOutcome, chaseText } from '../../server/src/cricket/words.js';

export * from '../../server/src/cricket/words.js';

// Turning balls into words and symbols. The words are shared with the server.

const EXTRA_LABEL = { wide: 'wd', noball: 'nb', bye: 'b', legbye: 'lb' };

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

// What a screen reader says out loud. Only the big moments: a ball every 2.5
// seconds would talk over everything else.
export function announcement(ball, oversPerInnings) {
  const score = `${ball.battingTeam} ${ball.score.runs} for ${ball.score.wickets}`;
  const result = ball.inningsComplete ? chaseText(ball, oversPerInnings) ?? 'End of innings' : '';
  if (result) return `${ballOutcome(ball)}. ${result}. ${score}.`;
  if (ball.wicket || ball.runsBat >= 4) return `${ballOutcome(ball)}. ${score}.`;
  return null;
}

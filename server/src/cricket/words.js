import { TEAMS } from './teams.js';

// Saying what happened in words. Pure functions, shared by the server
// (commentary, Ask the match) and the web app.

export const teamName = (code) => TEAMS[code]?.name ?? code;
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const EXTRA_NAME = { wide: 'wide', noball: 'no-ball', bye: 'bye', legbye: 'leg bye' };
const WICKET_TEXT = { bowled: 'bowled', caught: 'caught', lbw: 'lbw', stumped: 'stumped' };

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

// What happened and who did it, in one sentence that can't be misread.
export function eventText(ball) {
  const { batter, bowler, runsBat, extras, extraType, wicket } = ball;
  if (wicket) return `${bowler} gets the wicket of ${batter}, out ${WICKET_TEXT[wicket]}`;
  if (extraType === 'wide') return `${bowler} bowls a wide, ${plural(extras, 'extra run')}`;
  if (extraType === 'noball') return `${bowler} bowls a no-ball${runsBat ? `, and ${batter} scores ${runsBat} off it` : ''}`;
  if (extraType) return `The batters run ${plural(extras, EXTRA_NAME[extraType])}, not credited to ${batter}`;
  if (runsBat === 6) return `${batter} hits ${bowler} for SIX`;
  if (runsBat === 4) return `${batter} hits ${bowler} for FOUR`;
  return runsBat === 0 ? `${bowler} bowls to ${batter}, no run` : `${batter} scores ${plural(runsBat, 'run')} off ${bowler}`;
}

// A line of commentary without any AI.
export function plainLine(ball) {
  return `${ball.bowler} to ${ball.batter}: ${ballOutcome(ball)}. ${teamName(ball.battingTeam)} ${ball.score.runs}/${ball.score.wickets}.`;
}

function capital(s) {
  return s[0].toUpperCase() + s.slice(1);
}

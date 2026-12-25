import { expect, it } from 'vitest';
import { TEAMS } from '../../server/src/cricket/teams.js';
import { matchFacts, OFF_THE_FIELD, picture } from '../src/players.js';
import { lookFor } from '../src/stage/look.js';

const ALL = Object.values(TEAMS).flatMap((t) => t.players);
const ball = (over) => ({
  innings: 1, batter: 'A', bowler: 'X', runsBat: 0, extras: 0, extraType: null, legal: true, wicket: null, dismissed: null, ...over,
});

it('has pictures and a fun fact for every player', () => {
  for (const name of ALL) {
    expect(picture(name), name).toBeTruthy();
    expect(picture(name, 'cheer'), name).toBeTruthy();
    expect(OFF_THE_FIELD[name], name).toBeTruthy();
  }
});

it('no two players in a team look the same', () => {
  for (const { players } of Object.values(TEAMS)) {
    expect(new Set(players.map((n) => `${lookFor(n).gear}-${lookFor(n).glasses}`)).size).toBe(11);
  }
});

it('counts batting facts from the balls', () => {
  const balls = [
    ball({ runsBat: 6 }), ball({ runsBat: 1, bowler: 'Y' }), ball({ runsBat: 1, bowler: 'Y' }), ball(),
    ball({ extraType: 'wide', extras: 1, legal: false }), // not a ball faced
    ball({ runsBat: 4, batter: 'B' }), ball({ runsBat: 4, innings: 2 }), // someone else, another innings
  ];
  expect(matchFacts(balls, 1, 'A', 'bat')).toEqual([
    'Scored 6 of those 8 runs off X.', '1 boundary made 75% of the runs.', 'No run off 1 of 4 balls faced.',
  ]);
  expect(matchFacts(balls, 1, 'C', 'bat')).toEqual(['Yet to face a ball.']);
});

it('counts bowling facts from the balls', () => {
  const balls = [
    ball({ wicket: 'bowled', dismissed: 'A' }), ball({ wicket: 'lbw', dismissed: 'B' }), ball({ runsBat: 4 }), ball({ extraType: 'bye', extras: 1 }),
  ];
  expect(matchFacts(balls, 1, 'X', 'bowl')).toEqual(['Got A and B out.', '2 dot balls bowled.', 'Hit for 1 boundary.']);
  expect(matchFacts([ball()], 1, 'X', 'bowl')).toEqual(['No wickets in this innings yet.', '1 dot ball bowled.', 'Not hit for a single boundary.']);
});

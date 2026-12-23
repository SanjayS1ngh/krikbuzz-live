import { describe, expect, it } from 'vitest';
import { applyBall, newInnings, oversString, runRate } from '../../server/src/cricket/engine.js';
import { addBalls, groupOvers, newMatchState } from '../src/matchState.js';
import { announcement, ballNumber, ballOutcome, ballSymbol, chaseText } from '../src/format.js';

// Builds balls exactly as the server sends them, from a list of deliveries.
function serverBalls(deliveries, { innings = 1, target = null, firstSeq = 1, overs = 20 } = {}) {
  const [battingTeam, bowlingTeam] = innings % 2 ? ['MUM', 'CHE'] : ['CHE', 'MUM'];
  let state = newInnings({ innings, battingTeam, bowlingTeam, target, oversPerInnings: overs });
  return deliveries.map((d, i) => {
    const r = applyBall(state, { bowler: 'Bala Murugan', ...d });
    state = r.state;
    const b = r.ball;
    return {
      ...b, type: 'ball', seq: firstSeq + i, game: Math.ceil(innings / 2), inningsInGame: innings % 2 ? 1 : 2,
      score: { runs: b.runs, wickets: b.wickets, overs: oversString(b.legalBalls), runRate: runRate(b.runs, b.legalBalls), target },
    };
  });
}

const one = { runsBat: 1 };
const dot = { runsBat: 0 };
const wide = { runsBat: 0, extraType: 'wide', extraRuns: 1 };

describe('addBalls', () => {
  it('works out the same score and figures as the server', () => {
    const balls = serverBalls([{ runsBat: 4 }, one, wide, { runsBat: 0, wicket: 'bowled' }, { runsBat: 6 }]);
    const s = addBalls(newMatchState(20), balls);
    expect(s.innings[1]).toMatchObject({ runs: 12, wickets: 1, legalBalls: 4 });
    expect(s.innings[1].batters['Arjun Mehta']).toMatchObject({ runs: 5, balls: 2, fours: 1, out: false });
    expect(s.innings[1].runs).toBe(balls.at(-1).score.runs);
    expect(s.lastSeq).toBe(5);
  });

  it('ignores balls it already has, so an overlapping replay is harmless', () => {
    const balls = serverBalls([one, one, one, one]);
    let s = addBalls(newMatchState(20), balls.slice(0, 3));
    s = addBalls(s, balls);
    expect(s.balls.map((b) => b.seq)).toEqual([1, 2, 3, 4]);
    expect(s.innings[1].runs).toBe(4);
    expect(addBalls(s, balls)).toBe(s);
  });

  it('keeps both innings of a game, and drops them when a new game starts', () => {
    const first = serverBalls(Array(6).fill(one), { overs: 1 });
    const second = serverBalls(Array(6).fill(dot), { innings: 2, target: 7, firstSeq: 7, overs: 1 });
    let s = addBalls(newMatchState(1), [...first, ...second]);
    expect(Object.keys(s.innings)).toEqual(['1', '2']);
    s = addBalls(s, serverBalls([one], { innings: 3, firstSeq: 13, overs: 1 }));
    expect(Object.keys(s.innings)).toEqual(['3']);
  });
});

describe('groupOvers', () => {
  it('puts the newest over and ball first, and counts extras in the over', () => {
    const overs = groupOvers(serverBalls([one, wide, dot, dot, dot, dot, dot, { runsBat: 4 }]));
    expect(overs.map((o) => [o.over, o.runs])).toEqual([[2, 4], [1, 2]]);
    expect(overs[1].balls[0].seq).toBe(7);
  });
});

describe('wording', () => {
  it('uses scorer symbols and plain words', () => {
    const [four, wd, out] = serverBalls([{ runsBat: 4 }, wide, { runsBat: 0, wicket: 'caught' }]);
    expect(ballSymbol(four)).toEqual({ text: '4', kind: 'four' });
    expect(ballSymbol(wd)).toEqual({ text: 'wd', kind: 'extra' });
    expect(ballOutcome(out)).toBe('OUT! Arjun Mehta caught');
    expect([four, wd, out].map(ballNumber)).toEqual(['0.1', '0.2', '0.2']);
  });

  it('describes the chase and every kind of result', () => {
    const chase = (d, target) => chaseText(serverBalls(d, { innings: 2, target, overs: 1 }).at(-1), 1);
    expect(chaseText(serverBalls([one])[0], 20)).toBe(null);
    expect(chase([one], 11)).toBe('Need 10 runs from 5 balls (12.00 an over)');
    expect(chase([{ runsBat: 6 }], 6)).toBe('Chennai Chargers won by 10 wickets');
    expect(chase(Array(6).fill(one), 7)).toBe('Match tied');
    expect(chase(Array(6).fill(one), 8)).toBe('Mumbai Mavericks won by 1 run');
  });

  it('announces only the big moments', () => {
    const [single, six] = serverBalls([one, { runsBat: 6 }]);
    expect(announcement(single, 20)).toBe(null);
    expect(announcement(six, 20)).toBe('SIX. MUM 7 for 0.');
  });
});

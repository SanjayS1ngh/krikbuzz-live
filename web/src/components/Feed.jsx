import { useMemo, useState } from 'react';
import { ballNumber, ballOutcome, plural } from '../format.js';
import { groupOvers } from '../matchState.js';
import { picture } from '../players.js';
import { Summary } from './Summary.jsx';
import { BallChip } from './BallChip.jsx';

const PAGE = 6; // overs shown at first, and added by each "Show earlier overs"

export function Feed({ balls, commentary, summaries }) {
  const [shown, setShown] = useState(PAGE);
  const overs = useMemo(() => groupOvers(balls), [balls]);
  return (
    <div className="feed">
      {overs.slice(0, shown).map((over, i) => (
        <article key={over.key} className="over">
          {/* above the last over of a finished innings */}
          {summaries[over.innings] && overs[i - 1]?.innings !== over.innings && <Summary summary={summaries[over.innings]} team={over.battingTeam} />}
          <header>
            <h2>Over {over.over}</h2>
            <p>{plural(over.runs, 'run')}{over.wickets > 0 && `, ${plural(over.wickets, 'wicket')}`}</p>
            <p className="over-score">{over.battingTeam} {over.score.runs}/{over.score.wickets}</p>
          </header>
          <ol>
            {over.balls.map((ball) => (
              <li key={ball.seq} className="ball">
                <span className="ball-number">{ballNumber(ball)}</span>
                <img src={picture(ball.wicket ? ball.bowler : ball.batter)} alt="" width="56" height="56" loading="lazy" />
                <BallChip ball={ball} decorative />
                <p>
                  <strong>{ballOutcome(ball)}</strong><span>{ball.bowler} to {ball.batter}</span>
                  {commentary[ball.seq] && <span className="commentary">{commentary[ball.seq]}</span>}
                </p>
              </li>
            ))}
          </ol>
        </article>
      ))}
      {overs.length > shown && (
        <button className="button more" onClick={() => setShown(shown + PAGE)}>Show earlier overs</button>
      )}
    </div>
  );
}

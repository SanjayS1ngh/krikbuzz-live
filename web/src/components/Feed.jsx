import { useMemo, useState } from 'react';
import { ballNumber, ballOutcome, plural } from '../format.js';
import { groupOvers } from '../matchState.js';
import { BallChip } from './BallChip.jsx';

const PAGE = 6; // overs shown at first, and added by each "Show earlier overs"

export function Feed({ balls, commentary }) {
  const [shown, setShown] = useState(PAGE);
  const overs = useMemo(() => groupOvers(balls), [balls]);
  return (
    <div className="feed">
      {overs.slice(0, shown).map((over) => (
        <article key={over.key} className="over">
          <header>
            <h3>Over {over.over}</h3>
            <p>{plural(over.runs, 'run')}{over.wickets > 0 && `, ${plural(over.wickets, 'wicket')}`}</p>
            <p className="over-score">{over.battingTeam} {over.score.runs}/{over.score.wickets}</p>
          </header>
          <Commentary line={commentary[over.key]} />
          <ol>
            {over.balls.map((ball) => (
              <li key={ball.seq} className="ball">
                <span className="ball-number">{ballNumber(ball)}</span>
                <BallChip ball={ball} decorative />
                <p><strong>{ballOutcome(ball)}</strong><span>{ball.bowler} to {ball.batter}</span></p>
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

// The AI label only appears on lines the AI really wrote.
function Commentary({ line }) {
  if (!line) return null;
  return <p className="commentary">{line.by === 'ai' && <span className="ai-tag">AI</span>}{line.text}</p>;
}

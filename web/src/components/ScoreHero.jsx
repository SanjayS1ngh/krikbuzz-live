import { ballOutcome, chaseText, teamName } from '../format.js';
import { groupOvers } from '../matchState.js';
import { oversString } from '../../../server/src/cricket/engine.js';
import { BallChip } from './BallChip.jsx';

// The scoreboard. Its colour is the batting team's, so a change of innings is
// visible at a glance. The score comes straight from the server's last ball.
export function ScoreHero({ match, connection }) {
  const ball = match.balls.at(-1);
  const innings = match.innings[ball.innings];
  const over = groupOvers(match.balls.slice(-24))[0];
  const chase = chaseText(ball, match.oversPerInnings);
  const bowler = innings.bowler ?? innings.lastOverBowler;
  const figures = innings.bowlers[bowler];

  return (
    <section className="hero" data-team={ball.battingTeam} aria-label="Scoreboard">
      <div className="hero-top">
        <h1>{teamName(ball.battingTeam)} <span>v {teamName(ball.bowlingTeam)}</span></h1>
        <p className={`connection ${connection}`} role="status">
          {connection === 'live' ? 'Live' : connection === 'connecting' ? 'Connecting…' : 'Reconnecting…'}
        </p>
      </div>

      <div className="score">
        <p className="score-main">
          <span className="sr-only">{ball.score.runs} runs for {ball.score.wickets} wickets</span>
          <span aria-hidden="true">{ball.score.runs}<i>/</i>{ball.score.wickets}</span>
        </p>
        <dl className="score-side">
          <div><dt>Overs</dt><dd>{ball.score.overs}<small> / {match.oversPerInnings}</small></dd></div>
          <div><dt>Run rate</dt><dd>{ball.score.runRate.toFixed(2)}</dd></div>
        </dl>
      </div>
      <p className="chase">{chase ?? `Game ${ball.game}, first innings`}</p>

      <div className="last-ball" key={ball.seq}>
        <BallChip ball={ball} decorative />
        <p><strong>{ballOutcome(ball)}</strong><span>{ball.bowler} to {ball.batter}</span></p>
      </div>

      <div className="this-over">
        <h2>Over {over.over}</h2>
        <ol>{over.balls.toReversed().map((b) => <li key={b.seq}><BallChip ball={b} /></li>)}</ol>
      </div>

      <ul className="crease">
        {[innings.striker, innings.nonStriker].filter(Boolean).map((name) => {
          const { runs, balls, out } = innings.batters[name];
          if (out) return null;
          const onStrike = name === innings.striker;
          return (
            <li key={name}>
              <span>{name}{onStrike && <em> on strike</em>}</span>
              <b>{runs}<small> ({balls})</small></b>
            </li>
          );
        })}
        {figures && (
          <li className="bowling">
            <span>{bowler}<em> bowling</em></span>
            <b>{figures.wickets}/{figures.runs}<small> ({oversString(figures.balls)})</small></b>
          </li>
        )}
      </ul>
    </section>
  );
}

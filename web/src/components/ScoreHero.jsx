import { ballOutcome, chaseText, teamName } from '../format.js';
import { groupOvers } from '../matchState.js';
import { shoutFor } from '../stage/look.js';
import { oversString } from '../../../server/src/cricket/engine.js';
import { BallChip } from './BallChip.jsx';
import Stage from './Stage.jsx';

// The scoreboard. Its colour is the batting team's, so a change of innings is
// visible at a glance. The score comes straight from the server's last ball.
export function ScoreHero({ match, connection }) {
  const ball = match.balls.at(-1);
  const innings = match.innings[ball.innings];
  const over = groupOvers(match.balls.slice(-24))[0];
  const chase = chaseText(ball, match.oversPerInnings);
  const shout = shoutFor(ball);

  // Who to show: the batter on strike (or the last one, once the side is all out).
  const striker = innings.striker ?? ball.batter;
  const partner = innings.nonStriker;
  const bowler = innings.bowler ?? innings.lastOverBowler;
  const figures = innings.bowlers[bowler];

  return (
    <section className="hero" data-team={ball.battingTeam} aria-label="Scoreboard">
      {shout && <p className="shout" key={ball.seq} aria-hidden="true">{shout}</p>}
      <Stage
        ball={ball}
        batter={{ name: striker, team: ball.battingTeam }}
        bowler={{ name: bowler, team: ball.bowlingTeam }}
      />
      <div className="hero-inner">
        <div className="board">
          <p className={`connection ${connection}`} role="status">
            {connection === 'live' ? 'Live' : connection === 'connecting' ? 'Connecting…' : 'Reconnecting…'}
          </p>
          <h1>{teamName(ball.battingTeam)} <span>v {teamName(ball.bowlingTeam)}</span></h1>
          <p className="score-main">
            <span className="sr-only">{ball.score.runs} runs for {ball.score.wickets} wickets</span>
            <span aria-hidden="true">{ball.score.runs}<i>/</i>{ball.score.wickets}</span>
          </p>
          <dl className="score-side">
            <div><dt>Overs</dt><dd>{ball.score.overs}<small> / {match.oversPerInnings}</small></dd></div>
            <div><dt>Run rate</dt><dd>{ball.score.runRate.toFixed(2)}</dd></div>
          </dl>
          <p className="chase">{chase ?? `Game ${ball.game}, first innings`}</p>
          <div className="this-over">
            <h2>Over {over.over}</h2>
            <ol>{over.balls.toReversed().map((b) => <li key={b.seq}><BallChip ball={b} /></li>)}</ol>
          </div>
          <p className="last-ball" key={ball.seq}>{ballOutcome(ball)}</p>
        </div>

        <div className="plate plate-bat">
          <PlayerLine name={striker} note="on strike" value={innings.batters[striker]} />
          {partner && <PlayerLine name={partner} value={innings.batters[partner]} small />}
        </div>
        <div className="plate plate-bowl">
          <p className="player">
            <span>{bowler}<em>bowling</em></span>
            <b>{figures.wickets}/{figures.runs}<small> ({oversString(figures.balls)})</small></b>
          </p>
        </div>
      </div>
    </section>
  );
}

function PlayerLine({ name, note, value, small }) {
  return (
    <p className={small ? 'player small' : 'player'}>
      <span>{name}{note && <em>{note}</em>}</span>
      <b>{value.runs}<small> ({value.balls})</small></b>
    </p>
  );
}

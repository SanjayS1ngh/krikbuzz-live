import { useCallback, useEffect, useRef } from 'react';
import { ballOutcome, chaseText, teamName } from '../format.js';
import { groupOvers } from '../matchState.js';
import { createCelebration } from '../stage/celebrate.js';
import { shoutFor } from '../stage/look.js';
import { oversString } from '../../../server/src/cricket/engine.js';
import { BallChip } from './BallChip.jsx';
import { Reactions } from './Reactions.jsx';
import { Stadium } from './Stadium.jsx';
import Stage from './Stage.jsx';

// The live page: the score on the stadium's big screen, and the batter and bowler
// on the pitch acting out every ball. The score comes from the server's last ball.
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

  // Celebrations. Emoji keep to the space between the score and the buttons.
  const canvas = useRef(null);
  const party = useRef(null);
  const stage = useRef(null);
  const screen = useRef(null);
  const buttons = useRef(null);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    party.current = createCelebration(canvas.current, () => ({
      top: screen.current.getBoundingClientRect().bottom,
      bottom: buttons.current.getBoundingClientRect().top,
    }));
    return () => { party.current.dispose(); party.current = null; };
  }, []);
  const firstSeq = useRef(ball.seq); // the ball that was already there when the page opened
  useEffect(() => {
    if (shout && ball.seq !== firstSeq.current) party.current?.play(shout, ball.battingTeam);
  }, [ball.seq]); // eslint-disable-line react-hooks/exhaustive-deps
  const throwPaper = useCallback((x, y) => party.current?.cheer(x, y), []);

  // The floodlights follow the cursor.
  function onPointerMove(e) {
    if (e.pointerType !== 'mouse') return;
    const box = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--x', `${e.clientX - box.left}px`);
    e.currentTarget.style.setProperty('--y', `${e.clientY - box.top}px`);
  }

  return (
    <section className="scene" onPointerMove={onPointerMove} data-team={ball.battingTeam} aria-label="Scoreboard">
      <Stadium />
      <div className="spotlight" />
      {shout && <p className="shout" key={ball.seq} aria-hidden="true">{shout}</p>}
      <div className="screen" ref={screen}>
        <p className={`connection ${connection}`} role="status">
          {connection === 'live' ? 'Live' : connection === 'connecting' ? 'Connecting…' : 'Reconnecting…'}
        </p>
        <h1>{teamName(ball.battingTeam)} <span>v {teamName(ball.bowlingTeam)}</span></h1>
        <p className="score-main">
          <span className="sr-only">{ball.score.runs} runs for {ball.score.wickets} wickets</span>
          <span aria-hidden="true">{ball.score.runs}/{ball.score.wickets}</span>
        </p>
        <p className="chase">{chase ?? `Game ${ball.game}, first innings`}</p>
        <dl className="score-side">
          <div><dt>Overs</dt><dd>{ball.score.overs}/{match.oversPerInnings}</dd></div>
          <div><dt>Run rate</dt><dd>{ball.score.runRate.toFixed(2)}</dd></div>
        </dl>
      </div>
      <div className="pitch">
        <Stage
          ball={ball}
          batter={{ name: striker, team: ball.battingTeam }}
          bowler={{ name: bowler, team: ball.bowlingTeam }}
          onCheer={throwPaper}
          ref={stage}
        />
      </div>
      <Reactions ref={buttons} onReact={(kind) => { party.current?.react(kind); stage.current?.react(kind); }} />
      <canvas ref={canvas} className="party" aria-hidden="true" />
      <div className="strip">
        <div className="strip-bat">
          <Batter name={striker} note="on strike" value={innings.batters[striker]} />
          {partner && <Batter name={partner} value={innings.batters[partner]} small />}
        </div>
        <div className="strip-over">
          <p className="last-ball" key={ball.seq}>{ballOutcome(ball)}</p>
          <div className="this-over">
            <h2>Over {over.over}</h2>
            <ol>{over.balls.toReversed().map((b) => <li key={b.seq}><BallChip ball={b} /></li>)}</ol>
          </div>
        </div>
        <div className="strip-bowl">
          <p><b>{bowler} {figures.wickets}/{figures.runs}</b></p>
          <p>bowling, {oversString(figures.balls)} overs</p>
        </div>
      </div>
    </section>
  );
}

function Batter({ name, note, value, small }) {
  const figures = <> off {value.balls}{note && `, ${note}`}</>;
  return small ? <p>{name} {value.runs}{figures}</p> : <p><b>{name} {value.runs}</b><span>{figures}</span></p>;
}

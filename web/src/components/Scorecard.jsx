import { oversString, runRate } from '../../../server/src/cricket/engine.js';
import { teamName } from '../format.js';

// Batting and bowling figures for both innings of the current game, newest first.
export function Scorecard({ match }) {
  const how = Object.fromEntries(
    match.balls.filter((b) => b.wicket).map((b) => [`${b.innings}-${b.dismissed}`, howOut(b)]),
  );
  return (
    <div className="scorecard">
      {Object.values(match.innings).toReversed().map((inn) => {
        const fromBat = Object.values(inn.batters).reduce((sum, b) => sum + b.runs, 0);
        return (
          <article key={inn.innings}>
            <header>
              <h3>{teamName(inn.battingTeam)}</h3>
              <p>{inn.runs}/{inn.wickets} <small>({oversString(inn.legalBalls)} overs)</small></p>
            </header>
            <table>
              <caption className="sr-only">{teamName(inn.battingTeam)} batting</caption>
              <thead>
                <tr><th scope="col">Batter</th><Num abbr="Runs">R</Num><Num abbr="Balls">B</Num><Num abbr="Fours">4s</Num><Num abbr="Sixes">6s</Num><Num abbr="Strike rate">SR</Num></tr>
              </thead>
              <tbody>
                {Object.entries(inn.batters).map(([name, b]) => (
                  <tr key={name}>
                    <th scope="row">{name}<small>{b.out ? how[`${inn.innings}-${name}`] ?? 'out' : 'not out'}</small></th>
                    <td><b>{b.runs}</b></td><td>{b.balls}</td><td>{b.fours}</td><td>{b.sixes}</td>
                    <td>{b.balls ? Math.round((b.runs * 100) / b.balls) : '–'}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><th scope="row">Extras</th><td><b>{inn.runs - fromBat}</b></td><td colSpan={4} /></tr></tfoot>
            </table>
            <table>
              <caption className="sr-only">{teamName(inn.bowlingTeam)} bowling</caption>
              <thead>
                <tr><th scope="col">Bowler</th><Num abbr="Overs">O</Num><Num abbr="Runs">R</Num><Num abbr="Wickets">W</Num><Num abbr="Economy">Econ</Num></tr>
              </thead>
              <tbody>
                {Object.entries(inn.bowlers).map(([name, b]) => (
                  <tr key={name}>
                    <th scope="row">{name}</th>
                    <td>{oversString(b.balls)}</td><td>{b.runs}</td><td><b>{b.wickets}</b></td>
                    <td>{b.balls ? runRate(b.runs, b.balls).toFixed(1) : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </article>
        );
      })}
    </div>
  );
}

// Short heading on screen, full word for screen readers.
function Num({ abbr, children }) {
  return <th scope="col"><span aria-hidden="true">{children}</span><span className="sr-only">{abbr}</span></th>;
}

function howOut(ball) {
  const prefix = { bowled: 'b', caught: 'caught, b', lbw: 'lbw, b', stumped: 'stumped, b' }[ball.wicket];
  return `${prefix} ${ball.bowler}`;
}

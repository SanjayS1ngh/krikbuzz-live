import { useState } from 'react';
import { oversString, runRate } from '../../../server/src/cricket/engine.js';
import { teamName } from '../format.js';
import { Summary } from './Summary.jsx';
import { matchFacts, OFF_THE_FIELD, picture } from '../players.js';

// One innings at a time, with every player's face. Point at a player, tap one, or
// reach one with the Tab key, and their portrait and facts show beside the table.
export function Scorecard({ match, summaries }) {
  const [chosenInnings, setInnings] = useState(null); // null = the one being played
  const [role, setRole] = useState('bat');
  const [chosen, setChosen] = useState(null);

  const all = Object.values(match.innings);
  const inn = match.innings[chosenInnings] ?? all.at(-1); // a new game brings new innings
  const team = role === 'bat' ? inn.battingTeam : inn.bowlingTeam;
  const names = Object.keys(role === 'bat' ? inn.batters : inn.bowlers);
  const shown = names.includes(chosen) ? chosen : role === 'bat' ? inn.striker ?? names[0] : inn.bowler ?? names[0];

  return (
    <div className="page">
      <div className="page-head">
        <h1>{teamName(inn.battingTeam)} {inn.runs}/{inn.wickets} <small>{oversString(inn.legalBalls)} overs</small></h1>
        <div className="switches">
          <Switch label="Innings" value={inn.innings} onChange={setInnings} options={all.map((i) => [i.innings, teamName(i.battingTeam)])} />
          <Switch label="Batting or bowling" value={role} onChange={setRole} options={[['bat', 'Batting'], ['bowl', 'Bowling']]} />
        </div>
      </div>
      {inn.complete && summaries[inn.innings] && <Summary summary={summaries[inn.innings]} team={inn.battingTeam} />}
      <div className="card-columns">
        {role === 'bat'
          ? <Batting match={match} inn={inn} shown={shown} choose={setChosen} />
          : <Bowling inn={inn} shown={shown} choose={setChosen} />}
        <Profile name={shown} team={team} role={role} inn={inn} balls={match.balls} />
      </div>
    </div>
  );
}

function Switch({ label, value, onChange, options }) {
  return (
    <div className="switch-group" role="group" aria-label={label}>
      {options.map(([id, text]) => (
        <button key={id} aria-pressed={id === value} onClick={() => onChange(id)}>{text}</button>
      ))}
    </div>
  );
}

function Batting({ match, inn, shown, choose }) {
  const how = Object.fromEntries(
    match.balls.filter((b) => b.wicket && b.innings === inn.innings).map((b) => [b.dismissed, howOut(b)]),
  );
  const players = Object.entries(inn.batters);
  const extras = inn.runs - players.reduce((sum, [, b]) => sum + b.runs, 0);
  return (
    <table className="players">
      <caption className="sr-only">{teamName(inn.battingTeam)} batting</caption>
      <thead>
        <tr><th scope="col">Batter</th><Num abbr="Runs">R</Num><Num abbr="Balls">B</Num><Num abbr="Fours" extra>4s</Num><Num abbr="Sixes" extra>6s</Num><Num abbr="Strike rate" extra>SR</Num></tr>
      </thead>
      <tbody>
        {players.map(([name, b]) => (
          <Row key={name} name={name} note={b.out ? how[name] ?? 'out' : name === inn.striker ? 'on strike' : 'not out'} shown={shown} choose={choose}>
            <td className="main">{b.runs}</td><td>{b.balls}</td><td className="extra">{b.fours}</td><td className="extra">{b.sixes}</td>
            <td className="extra">{b.balls ? Math.round((b.runs * 100) / b.balls) : '–'}</td>
          </Row>
        ))}
      </tbody>
      <tfoot><tr><th scope="row">Extras</th><td className="main">{extras}</td><td /><td className="extra" /><td className="extra" /><td className="extra" /></tr></tfoot>
    </table>
  );
}

function Bowling({ inn, shown, choose }) {
  return (
    <table className="players">
      <caption className="sr-only">{teamName(inn.bowlingTeam)} bowling</caption>
      <thead>
        <tr><th scope="col">Bowler</th><Num abbr="Wickets">W</Num><Num abbr="Runs">R</Num><Num abbr="Overs">O</Num><Num abbr="Economy" extra>Econ</Num></tr>
      </thead>
      <tbody>
        {Object.entries(inn.bowlers).map(([name, b]) => (
          <Row key={name} name={name} note={name === inn.bowler ? 'bowling now' : teamName(inn.bowlingTeam)} shown={shown} choose={choose}>
            <td className="main">{b.wickets}</td><td>{b.runs}</td><td>{oversString(b.balls)}</td>
            <td className="extra">{b.balls ? runRate(b.runs, b.balls).toFixed(1) : '–'}</td>
          </Row>
        ))}
      </tbody>
    </table>
  );
}

function Row({ name, note, shown, choose, children }) {
  return (
    <tr className={name === shown ? 'shown' : undefined} onPointerEnter={(e) => { if (e.pointerType === 'mouse') choose(name); }} onClick={() => choose(name)}>
      <th scope="row">
        <button aria-pressed={name === shown} onFocus={() => choose(name)}>
          <img src={picture(name)} alt="" width="56" height="56" />
          <span>{name}<small>{note}</small></span>
        </button>
      </th>
      {children}
    </tr>
  );
}

function Profile({ name, team, role, inn, balls }) {
  const b = role === 'bat' ? inn.batters[name] : inn.bowlers[name];
  const facts = matchFacts(balls, inn.innings, name, role);
  return (
    <aside className="profile" data-team={team} aria-label={`About ${name}`}>
      <img src={picture(name, 'cheer')} alt="" width="360" height="360" />
      <div>
        <h2>{name}</h2>
        <p>{role === 'bat' ? `${b.runs} off ${b.balls}` : `${b.wickets}/${b.runs} in ${oversString(b.balls)} overs`}, {teamName(team)}</p>
        <ul>{facts.map((f) => <li key={f}>{f}</li>)}</ul>
        {OFF_THE_FIELD[name] && <p className="fun"><b>Off the field</b> {OFF_THE_FIELD[name]} <small>(just for fun, made up)</small></p>}
      </div>
    </aside>
  );
}

// Short heading on screen, full word for screen readers.
function Num({ abbr, extra, children }) {
  return <th scope="col" className={extra ? 'extra' : undefined}><span aria-hidden="true">{children}</span><span className="sr-only">{abbr}</span></th>;
}

function howOut(ball) {
  const prefix = { bowled: 'b', caught: 'caught, b', lbw: 'lbw, b', stumped: 'stumped, b' }[ball.wicket];
  return `${prefix} ${ball.bowler}`;
}

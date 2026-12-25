import { PanelState } from './States.jsx';

const SHOWN = 10;

// Everyone's points, updated live when an over is scored.
export function Leaderboard({ rows, me, failed, retry }) {
  if (rows === null) return <div className="board-empty"><PanelState what="the leaderboard" failed={failed} retry={retry} /></div>;
  if (rows.length === 0) return <p className="board-empty">No predictions yet. Make the first one and take the top spot.</p>;
  const top = rows.slice(0, SHOWN);
  const outside = me && !top.some((r) => r.userId === me.userId);
  return (
    <div className="scorecard leaderboard">
      <table>
        <caption className="sr-only">Top predictors</caption>
        <thead>
          <tr><th scope="col">Fan</th><th scope="col">Exact</th><th scope="col">Points</th></tr>
        </thead>
        <tbody>
          {top.map((r) => <Row key={r.userId} row={r} mine={r.userId === me?.userId} />)}
          {outside && <Row row={me} mine />}
        </tbody>
      </table>
    </div>
  );
}

function Row({ row, mine }) {
  return (
    <tr className={mine ? 'mine' : undefined}>
      <th scope="row"><span className="rank">{row.rank}</span><span className="fan">{row.name}</span>{mine && <em>you</em>}</th>
      <td>{row.correct}/{row.predictions}</td>
      <td><b>{row.points}</b></td>
    </tr>
  );
}

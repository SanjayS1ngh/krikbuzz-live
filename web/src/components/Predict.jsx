import { BUCKETS } from '../../../server/src/cricket/predictions.js';
import { plural } from '../format.js';

const LABEL = { '0-5': '0–5', '6-10': '6–10', '11+': '11+' };

// The prediction game: guess the runs in the next over before it starts.
export function Predict({ match, open, pick, sending, error, current, playing, last, me }) {
  const ball = match.balls.at(-1);
  const newInnings = open.innings !== ball.innings;
  const left = ball.inningsComplete ? 0 : 6 - ball.ballInOver;

  return (
    <section className="predict" aria-labelledby="predict-title">
      <div className="predict-ask">
        <h1 id="predict-title">{newInnings ? 'Runs in the first over of the next innings?' : `How many runs in over ${open.over}?`}</h1>
        <p>{left > 0 ? `${plural(left, 'ball')} left to choose` : 'Closes on the next ball'}</p>
      </div>

      <div className="buckets" role="group" aria-labelledby="predict-title">
        {BUCKETS.map((bucket) => {
          const chosen = current?.bucket === bucket;
          return (
            <button
              key={bucket}
              className="bucket"
              aria-pressed={chosen}
              disabled={Boolean(sending) || (Boolean(current) && !chosen)}
              onClick={() => { if (!current) pick(bucket); }}
            >
              {LABEL[bucket]}<small>{chosen ? 'your pick' : sending === bucket ? 'sending…' : 'runs'}</small>
            </button>
          );
        })}
      </div>

      <div className="predict-result" role="status">
        {error ? <p className="form-error">{error}</p>
          : playing ? <Playing prediction={playing} balls={match.balls} />
            : last ? <Result prediction={last} />
              : <p>10 points for the right answer, 3 for the one next to it.</p>}
        {me && <p className="standing">You: {plural(me.points, 'point')}, rank {me.rank}</p>}
      </div>
    </section>
  );
}

// My guess for the over being bowled now, with the runs so far.
function Playing({ prediction, balls }) {
  const runs = balls
    .filter((b) => b.innings === prediction.innings && b.over === prediction.over)
    .reduce((sum, b) => sum + b.runsBat + b.extras, 0);
  return <p>Over {prediction.over}: you said <b>{LABEL[prediction.bucket]}</b>, {plural(runs, 'run')} so far</p>;
}

function Result({ prediction: p }) {
  if (p.status === 'void') return <p>Over {p.over} was never bowled, so it doesn't count</p>;
  return (
    <p className="result" key={p.id}>
      <b className={p.points === 10 ? 'points win' : 'points'}>+{p.points}</b>
      <span>Over {p.over} went for {plural(p.overRuns, 'run')}. You said {LABEL[p.bucket]}.</span>
    </p>
  );
}

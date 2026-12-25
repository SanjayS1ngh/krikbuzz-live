import { useEffect, useImperativeHandle, useRef, useState } from 'react';

// Puts the 3D players on the scoreboard. The 3D code is a separate file that
// loads after the score is already showing, so it never slows the score down.
// If the phone can't do 3D, the scoreboard simply appears without players.
export default function Stage({ ball, batter, bowler, onCheer, ref }) {
  const canvas = useRef(null);
  const stage = useRef(null);
  const latest = useRef(null);
  const [state, setState] = useState('loading'); // loading | ready | off
  const [touched, setTouched] = useState(false);
  latest.current = { batter, bowler, onCheer };
  useImperativeHandle(ref, () => ({ react: (kind) => stage.current?.react(kind) }), []);

  useEffect(() => {
    let stopped = false;
    import('../stage/scene.js').then(({ createStage }) => {
      if (stopped) return;
      stage.current = createStage(canvas.current, {
        calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
        onGrab: () => setTouched(true),
        onCheer: (x, y) => { setTouched(true); latest.current.onCheer(x, y); },
      });
      stage.current.setPlayers(latest.current);
      setState('ready');
    }).catch(() => { if (!stopped) setState('off'); });
    return () => {
      stopped = true;
      stage.current?.dispose();
      stage.current = null;
    };
  }, []);

  // Order matters: act out the ball first, then change players when it is over.
  const firstSeq = useRef(ball.seq);
  useEffect(() => {
    if (ball.seq !== firstSeq.current) stage.current?.play(ball);
  }, [ball]);
  useEffect(() => {
    stage.current?.setPlayers({ batter, bowler });
  }, [batter.name, bowler.name, batter.team]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="stage" data-state={state}>
      <canvas ref={canvas} role="img" aria-label={`${batter.name} batting and ${bowler.name} bowling`} />
      {state === 'ready' && !touched && <p className="stage-hint" aria-hidden="true">Pick up a player, or tap the ground to cheer</p>}
    </div>
  );
}

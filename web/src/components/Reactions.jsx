import { useEffect, useRef, useState } from 'react';
import { createCelebration } from '../stage/celebrate.js';

const REACTIONS = [
  { id: 'celebrate', label: 'Celebrate', emoji: '🎉' },
  { id: 'clap', label: 'Clap', emoji: '👏' },
  { id: 'fire', label: 'On fire', emoji: '🔥' },
  { id: 'love', label: 'Love it', emoji: '❤️' },
  { id: 'sad', label: 'Heartbroken', emoji: '💔' },
];

// One tap fills the fan's own screen with emoji, and the players join in.
// onReact(id) tells the stage. It stays on this screen: other fans don't see it.
export function Reactions({ onReact }) {
  const canvas = useRef(null);
  const party = useRef(null);
  const [still, setStill] = useState(null); // for people who prefer no motion: one big emoji
  useEffect(() => {
    party.current = createCelebration(canvas.current);
    return () => party.current.dispose();
  }, []);
  useEffect(() => {
    if (!still) return;
    const timer = setTimeout(() => setStill(null), 1200);
    return () => clearTimeout(timer);
  }, [still]);

  function react({ id, emoji }) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setStill({ emoji });
    party.current.react(id);
    onReact(id);
  }

  return (
    <>
      <div className="reactions" role="group" aria-label="React to the match">
        {REACTIONS.map((r) => (
          <button key={r.id} aria-label={r.label} title={r.label} onClick={() => react(r)}><span aria-hidden="true">{r.emoji}</span></button>
        ))}
      </div>
      <canvas ref={canvas} className="party whole" aria-hidden="true" />
      {still && <p className="still" aria-hidden="true">{still.emoji}</p>}
    </>
  );
}

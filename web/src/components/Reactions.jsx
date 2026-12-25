import { useEffect, useState } from 'react';

const REACTIONS = [
  { id: 'celebrate', label: 'Celebrate', emoji: '🎉' },
  { id: 'clap', label: 'Clap', emoji: '👏' },
  { id: 'fire', label: 'On fire', emoji: '🔥' },
  { id: 'love', label: 'Love it', emoji: '❤️' },
  { id: 'sad', label: 'Heartbroken', emoji: '💔' },
];

// A tap brings a few emoji up around the ground, and the players join in: onReact(id).
// It stays on this screen: other fans don't see it.
export function Reactions({ onReact, ref }) {
  const [still, setStill] = useState(null); // for people who prefer no motion: one big emoji
  useEffect(() => {
    if (!still) return;
    const timer = setTimeout(() => setStill(null), 1200);
    return () => clearTimeout(timer);
  }, [still]);

  function react({ id, emoji }) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) setStill({ emoji });
    else onReact(id);
  }

  return (
    <>
      <div className="reactions" ref={ref} role="group" aria-label="React to the match">
        {REACTIONS.map((r) => (
          <button key={r.id} aria-label={r.label} title={r.label} onClick={() => react(r)}><span aria-hidden="true">{r.emoji}</span></button>
        ))}
      </div>
      {still && <p className="still" aria-hidden="true">{still.emoji}</p>}
    </>
  );
}

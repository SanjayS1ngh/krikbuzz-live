import { ballOutcome, ballSymbol } from '../format.js';

// One ball as a scorer's symbol. Screen readers hear the words instead.
// decorative: the words are already written next to it.
export function BallChip({ ball, decorative = false }) {
  const { text, kind } = ballSymbol(ball);
  return (
    <span className={`chip chip-${kind}`}>
      <span aria-hidden="true">{text}</span>
      {!decorative && <span className="sr-only">{ballOutcome(ball)}</span>}
    </span>
  );
}

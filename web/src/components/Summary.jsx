import { teamName } from '../format.js';

// How a finished innings went, with three highlights. The AI label only appears
// when the AI really wrote it.
export function Summary({ summary, team }) {
  return (
    <section className="panel summary" aria-label={`${teamName(team)} innings summary`}>
      <h2>{teamName(team)} innings{summary.by === 'ai' && <span className="ai-tag">AI summary</span>}</h2>
      <p>{summary.text}</p>
      <ul>{summary.highlights.map((h) => <li key={h}>{h}</li>)}</ul>
    </section>
  );
}

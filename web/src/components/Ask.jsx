const IDEAS = ["Who's on top right now?", 'Who is bowling best?', 'How did the last wicket fall?'];

// Ask the AI about the match. It answers from the live score.
export function Ask({ draft, type, ask, asking, answers, error, loggedIn }) {
  return (
    <div className="ask">
      <form onSubmit={(e) => { e.preventDefault(); ask(draft); }}>
        <input
          value={draft}
          onChange={(e) => type(e.target.value)}
          maxLength={200}
          placeholder="Ask about this match"
          aria-label="Ask about this match"
          autoComplete="off"
          enterKeyHint="send"
        />
        <button className="button primary" disabled={Boolean(asking) || !draft.trim()}>{loggedIn ? 'Ask' : 'Log in to ask'}</button>
      </form>
      <div className="ask-ideas" role="group" aria-label="Questions to try">
        {IDEAS.map((q) => <button key={q} className="button" disabled={Boolean(asking)} onClick={() => ask(q)}>{q}</button>)}
      </div>
      <p className="ask-status form-error" role="status">{error}</p>
      <div className="answers" aria-live="polite">
        {asking && <article><h3>{asking}</h3><p>Looking at the scorecard…</p></article>}
        {answers.map((a) => <article key={a.id}><h3>{a.question}</h3><p dir="auto">{a.answer}</p></article>)}
      </div>
      {answers.length > 0 && <p className="ask-note"><small>Written by AI from the live score. It can make mistakes.</small></p>}
    </div>
  );
}

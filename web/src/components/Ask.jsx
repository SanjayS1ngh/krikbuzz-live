import { speak, useVoice } from '../useVoice.js';

const IDEAS = ["Who's on top right now?", 'Who is bowling best?', 'How did the last wicket fall?'];

// Ask the AI about the match. It answers from the live score.
export function Ask({ draft, type, ask, asking, answers, error, loggedIn }) {
  const voice = useVoice({
    onHearing: type,
    onHeard: async (question) => {
      const answer = await ask(question.slice(0, 200));
      if (answer) speak(answer);
    },
  });
  // An old microphone problem must not hide what happens now.
  function askTyped(question) {
    voice.clearProblem();
    ask(question);
  }

  return (
    <div className="ask">
      <form onSubmit={(e) => { e.preventDefault(); askTyped(draft); }}>
        <input
          value={draft}
          onChange={(e) => { voice.clearProblem(); type(e.target.value); }}
          maxLength={200}
          placeholder={voice.listening ? 'Listening…' : 'Ask about this match'}
          aria-label="Ask about this match"
          autoComplete="off"
          enterKeyHint="send"
        />
        {voice.supported && (
          <button type="button" className="mic" aria-label={voice.listening ? 'Stop listening' : 'Ask by voice'} aria-pressed={voice.listening} disabled={Boolean(asking)} onClick={voice.toggle}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21" /></svg>
          </button>
        )}
        <button className="button primary" disabled={Boolean(asking) || !draft.trim()}>{loggedIn ? 'Ask' : 'Log in to ask'}</button>
      </form>
      <div className="ask-ideas" role="group" aria-label="Questions to try">
        {IDEAS.map((q) => <button key={q} className="button" disabled={Boolean(asking)} onClick={() => askTyped(q)}>{q}</button>)}
      </div>
      <p className="ask-status form-error" role="status">{voice.problem ?? error}</p>
      <div className="answers" aria-live="polite">
        {asking && <article><h2>{asking}</h2><p>Looking at the scorecard…</p></article>}
        {answers.map((a) => <article key={a.id}><h2>{a.question}</h2><p dir="auto">{a.answer}</p></article>)}
      </div>
      {answers.length > 0 && <p className="ask-note"><small>Written by AI from the live score. It can make mistakes.</small></p>}
    </div>
  );
}

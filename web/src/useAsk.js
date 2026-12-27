import { useState } from 'react';
import { api } from './api.js';
import { useAuth } from './auth.jsx';

// My questions and the answers. Lives above the tabs, so changing tab keeps them.
export function useAsk(matchId) {
  const { token, openLogin } = useAuth();
  const [draft, setDraft] = useState('');
  const [answers, setAnswers] = useState([]); // newest first
  const [asking, setAsking] = useState(null); // the question being answered
  const [error, setError] = useState(null);

  function type(text) {
    setDraft(text);
    setError(null);
  }

  // Returns the answer, or undefined if there is none.
  async function ask(question) {
    if (!question.trim() || asking) return;
    if (!token) {
      setDraft(question); // ready to send after logging in
      return openLogin();
    }
    setAsking(question);
    setError(null);
    try {
      const { answer, seq } = await api(`/matches/${matchId}/ask`, { method: 'POST', token, body: { question } });
      setAnswers((list) => [{ id: `${seq}-${list.length}`, question, answer }, ...list].slice(0, 20));
      setDraft('');
      return answer;
    } catch (err) {
      setDraft(question);
      setError(err.message);
    } finally {
      setAsking(null);
    }
  }

  return { draft, type, ask, asking, answers, error, loggedIn: Boolean(token) };
}

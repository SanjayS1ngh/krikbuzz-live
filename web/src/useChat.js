import { useState } from 'react';
import { api } from './api.js';
import { useAuth } from './auth.jsx';

// What I'm typing, and sending it. Lives above the tabs, so changing tab keeps my text.
export function useChat(matchId, receive) {
  const { token, user, openLogin } = useAuth();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);

  function type(text) {
    setDraft(text);
    setError(null);
  }

  async function send() {
    if (!draft.trim() || sending) return;
    if (!token) return openLogin(); // the text stays, ready to send after logging in
    setSending(true);
    setError(null);
    try {
      const { message } = await api(`/matches/${matchId}/chat`, { method: 'POST', token, body: { text: draft } });
      receive([message]);
      setDraft('');
    } catch (err) {
      setError(err.message); // the text stays, so it can be changed or sent again
    } finally {
      setSending(false);
    }
  }

  return { draft, type, send, sending, error, loggedIn: Boolean(token), myId: user?.id };
}

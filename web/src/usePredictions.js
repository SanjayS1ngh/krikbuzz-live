import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from './api.js';
import { useAuth } from './auth.jsx';
import { nextOver } from '../../server/src/cricket/predictions.js';

const sameOver = (a, b) => a.innings === b.innings && a.over === b.over;

// My guesses, which over is open, and making a guess.
// Which over is open comes from the latest ball, using the server's own rule,
// but the server always has the final word: it refuses a guess that is too late.
export function usePredictions(matchId, match, leaderboard) {
  const { token, user, openLogin } = useAuth();
  const [mine, setMine] = useState([]); // newest first
  const [me, setMe] = useState(null); // my rank and points
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(null); // the bucket being sent
  const [waiting, setWaiting] = useState(null); // picked before logging in

  const ball = match.balls.at(-1);
  const { innings, over } = nextOver(ball, match.oversPerInnings);
  const open = useMemo(() => ({ innings, over }), [innings, over]);

  const load = useCallback(async () => {
    const data = await api(`/matches/${matchId}/predictions`, { token });
    setMine(data.predictions);
    setMe(data.me);
  }, [matchId, token]);

  // A new leaderboard means an over was scored, so my points may have changed.
  // Spread over half a second, so all fans don't ask at the same instant.
  useEffect(() => {
    if (!token) {
      setMine([]);
      setMe(null);
      return;
    }
    const timer = setTimeout(() => load().catch(() => {}), Math.random() * 500);
    return () => clearTimeout(timer);
  }, [token, leaderboard, load]);

  useEffect(() => setError(null), [open]); // an old message doesn't belong to a new over

  const send = useCallback(async (target, bucket) => {
    setSending(bucket);
    setError(null);
    try {
      const { prediction } = await api(`/matches/${matchId}/predictions`, { method: 'POST', token, body: { ...target, bucket } });
      setMine((list) => [prediction, ...list]);
    } catch (err) {
      setError(err.message);
      if (err.status === 409) load().catch(() => {}); // perhaps guessed on another device
      if (err.status === 401) setWaiting({ ...target, bucket }); // sent again after logging in
    } finally {
      setSending(null);
    }
  }, [matchId, token, load]);

  function pick(bucket) {
    if (token) return send(open, bucket);
    setWaiting({ ...open, bucket });
    openLogin();
  }

  // Logged in after picking: send that guess, if its over is still open.
  useEffect(() => {
    if (!user || !waiting) return;
    setWaiting(null);
    if (sameOver(waiting, open)) send(open, waiting.bucket);
    else setError('That over has started. Pick for the next one.');
  }, [user, waiting, open, send]);

  return {
    open,
    pick,
    sending,
    error,
    me,
    current: mine.find((p) => sameOver(p, open)) ?? null, // my guess for the open over
    playing: mine.find((p) => p.status === 'pending' && sameOver(p, ball)) ?? null, // for the over being bowled
    last: mine.find((p) => p.status !== 'pending') ?? null, // my latest result
  };
}

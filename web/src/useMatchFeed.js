import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { addMessages } from './chatState.js';
import { addBalls, newMatchState } from './matchState.js';
import { readMatch, saveMatch } from './savedMatch.js';

// Keeps one match up to date:
//   1. Load the current game's balls over HTTP.
//   2. Open the WebSocket with since=<last seq>, and add each ball as it arrives.
//   3. If the connection drops, reconnect with the last seq we have. The server
//      replays what we missed, in order, so no ball is lost.

const SILENCE_MS = 10_000; // balls come every 2.5 s, so 10 s of silence = a dead connection
const LONG_GAP_MS = 120_000; // away this long: load the current game afresh instead of replaying
const MAX_RETRY_MS = 8_000;
const SAVE_MS = 5_000; // how often the match is saved on the phone, for opening it offline

export function useMatchFeed(matchId) {
  const [status, setStatus] = useState('loading'); // loading | ready | error
  const [connection, setConnection] = useState('connecting'); // connecting | live | reconnecting
  const [savedAt, setSavedAt] = useState(null); // set while showing the saved match, not a live one
  const [match, setMatch] = useState(null);
  const [leaderboard, setLeaderboard] = useState(null); // null until it has loaded
  const [chat, setChat] = useState(null); // null until it has loaded
  const [commentary, setCommentary] = useState({}); // ball seq -> the AI's line
  const [summaries, setSummaries] = useState({}); // innings -> its summary, once it is over
  const [failed, setFailed] = useState({}); // which extras didn't load, by name
  const loadExtras = useRef(() => {});
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0); // changing it starts everything again

  const receiveChat = useCallback((messages) => setChat((list) => addMessages(list ?? [], messages)), []);
  const receiveLines = useCallback((lines) => setCommentary((known) => ({
    ...known, ...Object.fromEntries(lines.filter((l) => l.by === 'ai').map((l) => [l.seq, l.text])),
  })), []);

  const receiveSummaries = useCallback((list) => setSummaries((known) => ({
    ...known, ...Object.fromEntries(list.map((s) => [s.innings, s])),
  })), []);

  useEffect(() => {
    let stopped = false;
    let ws = null;
    let state = null; // the latest match state, readable from socket callbacks
    let lastHeard = 0; // when we last got a ball (or the full game)
    let openedAt = 0; // when we last tried to connect
    let retries = 0;
    let retryTimer = null;
    let run = 0; // counts start() calls: only the newest may continue after waiting

    async function load() {
      const { match: info } = await api(`/matches/${matchId}`);
      let next = newMatchState(info.oversPerInnings);
      if (info.gameStartSeq !== null) {
        let since = info.gameStartSeq - 1;
        for (let more = true; more && !stopped; ) {
          const page = await api(`/matches/${matchId}/balls?since=${since}`);
          next = addBalls(next, page.balls);
          since = next.lastSeq;
          more = page.hasMore;
        }
      }
      return next;
    }

    // Chat, leaderboard, commentary and summaries. Asked for on every (re)connect, because missed ones
    // are not replayed. If one fails, the match carries on and that panel offers a retry.
    loadExtras.current = () => {
      const firstSeq = state?.balls[0]?.seq ?? 1;
      const extra = (name, path, receive) => {
        const done = (bad) => { if (!stopped) setFailed((f) => ({ ...f, [name]: bad })); };
        done(false);
        api(`/matches/${matchId}/${path}`).then((d) => {
          if (!stopped) receive(d);
        }, () => done(true));
      };
      extra('leaderboard', 'leaderboard', (d) => setLeaderboard(d.leaderboard));
      extra('chat', 'chat', (d) => receiveChat(d.messages));
      extra('commentary', `commentary?since=${firstSeq - 1}`, (d) => receiveLines(d.commentary));
      extra('summaries', 'summaries', (d) => receiveSummaries(d.summaries));
    };

    async function start() {
      const mine = ++run;
      clearTimeout(retryTimer);
      closeSocket();
      try {
        if (!state || Date.now() - lastHeard > LONG_GAP_MS) {
          const loaded = await load();
          if (stopped || mine !== run) return; // a newer start took over: two would open two connections
          state = loaded;
          lastHeard = Date.now();
          setMatch(state);
          setSavedAt(null);
          setStatus('ready');
        }
        openSocket();
        loadExtras.current();
      } catch (err) {
        if (stopped || mine !== run) return;
        if (state) return retryLater(); // keep the last score on screen and keep trying
        const saved = readMatch();
        if (saved) {
          // No internet since opening the app: show the last match, and keep trying.
          // lastHeard stays 0, so the first success loads the current game afresh.
          state = saved.state;
          setMatch(state);
          setSavedAt(saved.at);
          setFailed({ chat: true, leaderboard: true });
          setStatus('ready');
          return retryLater();
        }
        setError(err.message);
        setStatus('error');
      }
    }

    function openSocket() {
      openedAt = Date.now();
      const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
      ws = new WebSocket(`${scheme}://${location.host}/ws?matchId=${matchId}&since=${state.lastSeq}`);
      ws.onopen = () => {
        lastHeard = Date.now();
        setConnection('live');
      };
      ws.onmessage = (event) => {
        const message = JSON.parse(event.data);
        lastHeard = Date.now();
        retries = 0;
        if (message.type === 'ball') {
          state = addBalls(state, [message]);
          setMatch(state);
        }
        if (message.type === 'leaderboard') setLeaderboard(message.leaderboard);
        if (message.type === 'commentary') receiveLines(message.lines);
        if (message.type === 'summary') receiveSummaries([message.summary]);
        if (message.type === 'chat') receiveChat([message.message]);
      };
      ws.onclose = retryLater;
    }

    function closeSocket() {
      if (!ws) return;
      ws.onopen = ws.onmessage = ws.onclose = null; // a dead socket must not trigger another retry
      ws.close();
      ws = null;
    }

    // Wait longer after each failure, plus a random bit, so thousands of fans
    // who dropped together don't all come back in the same instant.
    function retryLater() {
      if (stopped) return;
      setConnection('reconnecting');
      const wait = Math.min(500 * 2 ** retries, MAX_RETRY_MS);
      retries += 1;
      clearTimeout(retryTimer);
      retryTimer = setTimeout(start, wait / 2 + Math.random() * (wait / 2));
    }

    // A phone that loses signal often gets no "closed" event, so watch for silence.
    const watchdog = setInterval(() => {
      if (ws && Date.now() - Math.max(lastHeard, openedAt) > SILENCE_MS) {
        closeSocket();
        retryLater();
      }
    }, 2000);

    // Back online, or back to this tab: don't wait for the timer.
    function wake() {
      if (document.visibilityState !== 'visible' || !state) return;
      const healthy = ws?.readyState === WebSocket.OPEN && Date.now() - lastHeard < SILENCE_MS;
      if (healthy || ws?.readyState === WebSocket.CONNECTING) return;
      retries = 0;
      start();
    }
    const save = () => { if (lastHeard) saveMatch(state); }; // never save the saved copy again as new
    const saver = setInterval(save, SAVE_MS);
    window.addEventListener('pagehide', save);
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);

    setStatus('loading');
    start();
    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      clearInterval(watchdog);
      clearInterval(saver);
      window.removeEventListener('pagehide', save);
      closeSocket();
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [matchId, attempt, receiveChat, receiveLines, receiveSummaries]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const retryExtras = useCallback(() => loadExtras.current(), []);
  return { status, connection, savedAt, match, leaderboard, chat, receiveChat, commentary, summaries, failed, retryExtras, error, retry };
}

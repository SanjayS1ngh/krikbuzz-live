import { useEffect, useState } from 'react';
import { useMatchFeed } from './useMatchFeed.js';
import { announcement } from './format.js';
import { useAsk } from './useAsk.js';
import { useChat } from './useChat.js';
import { usePredictions } from './usePredictions.js';
import { useRoute } from './useRoute.js';
import { picture } from './players.js';
import { Lineup } from './components/Lineup.jsx';
import { Nav } from './components/Nav.jsx';
import { ScoreHero } from './components/ScoreHero.jsx';
import { Predict } from './components/Predict.jsx';
import { Ask } from './components/Ask.jsx';
import { Chat } from './components/Chat.jsx';
import { Leaderboard } from './components/Leaderboard.jsx';
import { Feed } from './components/Feed.jsx';
import { Scorecard } from './components/Scorecard.jsx';
import { EmptyState, ErrorState, LoadingState, OfflineNote } from './components/States.jsx';

const MATCH_ID = 'demo';

export function App() {
  const feed = useMatchFeed(MATCH_ID);
  const { status, savedAt, match, error, retry } = feed;
  const { page, main } = useRoute();
  const playing = status === 'ready' && match.balls.length > 0;
  return (
    <div className="app">
      <Nav matchId={MATCH_ID} page={page} ball={playing ? match.balls.at(-1) : null} />
      <main ref={main} tabIndex={-1}>
        {savedAt && <OfflineNote savedAt={savedAt} />}
        {status === 'loading' && <LoadingState />}
        {status === 'error' && <ErrorState message={error} onRetry={retry} />}
        {status === 'ready' && !playing && <EmptyState />}
        {playing && <Match page={page} {...feed} />}
      </main>
    </div>
  );
}

function Match({ page, match, connection, leaderboard, chat, receiveChat, commentary, summaries, failed, retryExtras }) {
  // These live here, above the pages, so what you typed or asked is still there when you come back.
  const asking = useAsk(MATCH_ID);
  const chatting = useChat(MATCH_ID, receiveChat);
  const predictions = usePredictions(MATCH_ID, match, leaderboard);
  // The live page stays in place once opened, hidden, so the 3D players don't load again.
  const [seenLive, setSeenLive] = useState(page === 'live');
  if (page === 'live' && !seenLive) setSeenLive(true);

  return (
    <>
      <Announcer ball={match.balls.at(-1)} oversPerInnings={match.oversPerInnings} />
      {seenLive && <div hidden={page !== 'live'}><ScoreHero match={match} connection={connection} /></div>}
      {page === 'scorecard' && <Scorecard match={match} summaries={summaries} />}
      {page === 'balls' && <div className="page narrow"><h1>Ball by ball</h1><Feed balls={match.balls} commentary={commentary} summaries={summaries} /></div>}
      {page === 'predict' && (
        <WithLineup>
          <Predict match={match} {...predictions} />
          <section className="panel" aria-labelledby="board-title">
            <h2 id="board-title">Top predictors</h2>
            <Leaderboard rows={leaderboard} failed={failed.leaderboard} retry={retryExtras} me={predictions.me} />
          </section>
        </WithLineup>
      )}
      {page === 'chat' && (
        <WithLineup>
          <div><h1>Fan chat</h1><Chat messages={chat} failed={failed.chat} retry={retryExtras} {...chatting} /></div>
          <Crease match={match} />
        </WithLineup>
      )}
      {page === 'ask' && (
        <WithLineup>
          <div><h1>Ask the match</h1><Ask {...asking} /></div>
          <Crease match={match} />
        </WithLineup>
      )}
    </>
  );
}

function WithLineup({ children }) {
  return <div className="with-lineup"><div className="page two">{children}</div><Lineup /></div>;
}

// Who is batting and bowling now, beside the chat and the questions.
function Crease({ match }) {
  const inn = match.innings[match.balls.at(-1).innings];
  const bowler = inn.bowler ?? inn.lastOverBowler;
  const batters = [inn.striker, inn.nonStriker].filter((n) => n && !inn.batters[n].out);
  return (
    <section className="panel crease" aria-labelledby="crease-title">
      <h2 id="crease-title">Out in the middle</h2>
      <ul>
        {batters.map((n) => <li key={n}><img src={picture(n)} alt="" width="72" height="72" /><p>{n}<small>{inn.batters[n].runs} off {inn.batters[n].balls}</small></p></li>)}
        {bowler && <li><img src={picture(bowler)} alt="" width="72" height="72" /><p>{bowler}<small>{inn.bowlers[bowler].wickets}/{inn.bowlers[bowler].runs}, bowling</small></p></li>}
      </ul>
    </section>
  );
}

// Tells screen readers about wickets, boundaries and results, without interrupting.
function Announcer({ ball, oversPerInnings }) {
  const [text, setText] = useState('');
  useEffect(() => {
    const next = announcement(ball, oversPerInnings);
    if (next) setText(next);
  }, [ball, oversPerInnings]);
  return <p className="sr-only" aria-live="polite">{text}</p>;
}

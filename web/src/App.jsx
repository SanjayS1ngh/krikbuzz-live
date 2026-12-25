import { useEffect, useState } from 'react';
import { useMatchFeed } from './useMatchFeed.js';
import { announcement } from './format.js';
import { useAsk } from './useAsk.js';
import { useChat } from './useChat.js';
import { usePredictions } from './usePredictions.js';
import { Header } from './components/Header.jsx';
import { ScoreHero } from './components/ScoreHero.jsx';
import { Predict } from './components/Predict.jsx';
import { Ask } from './components/Ask.jsx';
import { Chat } from './components/Chat.jsx';
import { Leaderboard } from './components/Leaderboard.jsx';
import { Feed } from './components/Feed.jsx';
import { Scorecard } from './components/Scorecard.jsx';
import { Tabs } from './components/Tabs.jsx';
import { EmptyState, ErrorState, LoadingState, OfflineNote } from './components/States.jsx';

const MATCH_ID = 'demo';

export function App() {
  const { status, connection, savedAt, match, leaderboard, chat, receiveChat, commentary, failed, retryExtras, error, retry } = useMatchFeed(MATCH_ID);
  return (
    <>
      <Header />
      <main>
        {savedAt && <OfflineNote savedAt={savedAt} />}
        {status === 'loading' && <LoadingState />}
        {status === 'error' && <ErrorState message={error} onRetry={retry} />}
        {status === 'ready' && match.balls.length === 0 && <EmptyState />}
        {status === 'ready' && match.balls.length > 0 && <MatchScreen match={match} connection={connection} leaderboard={leaderboard} messages={chat} receiveChat={receiveChat} commentary={commentary} failed={failed} retryExtras={retryExtras} />}
      </main>
    </>
  );
}

function MatchScreen({ match, connection, leaderboard, messages, receiveChat, commentary, failed, retryExtras }) {
  const asking = useAsk(MATCH_ID);
  const chatting = useChat(MATCH_ID, receiveChat);
  const predictions = usePredictions(MATCH_ID, match, leaderboard);
  const wide = useMediaQuery('(min-width: 900px)');
  const feed = <Feed balls={match.balls} commentary={commentary} />;
  const card = <Scorecard match={match} />;
  const board = <Leaderboard rows={leaderboard} failed={failed.leaderboard} retry={retryExtras} me={predictions.me} />;
  const chat = <Chat messages={messages} failed={failed.chat} retry={retryExtras} {...chatting} />;
  const ask = <Ask {...asking} />;
  return (
    <div className="match">
      <ScoreHero match={match} connection={connection} />
      <Predict match={match} {...predictions} />
      <Announcer ball={match.balls.at(-1)} oversPerInnings={match.oversPerInnings} />
      {wide ? (
        // Room for both side by side; on a phone they are tabs.
        <div className="columns">
          <section aria-labelledby="feed-title"><h2 id="feed-title">Ball by ball</h2>{feed}</section>
          <div>
            <section aria-labelledby="ask-title"><h2 id="ask-title">Ask the match</h2>{ask}</section>
            <section aria-labelledby="chat-title"><h2 id="chat-title">Fan chat</h2>{chat}</section>
            <section aria-labelledby="board-title"><h2 id="board-title">Top predictors</h2>{board}</section>
            <section aria-labelledby="card-title"><h2 id="card-title">Scorecard</h2>{card}</section>
          </div>
        </div>
      ) : (
        <Tabs label="Match views" tabs={[
          { id: 'feed', label: 'Balls', content: feed },
          { id: 'ask', label: 'Ask', content: ask },
          { id: 'chat', label: 'Chat', content: chat },
          { id: 'card', label: 'Scorecard', content: card },
          { id: 'board', label: 'Predictors', content: board },
        ]} />
      )}
    </div>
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

function useMediaQuery(query) {
  const [matches, setMatches] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const media = matchMedia(query);
    const update = () => setMatches(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);
  return matches;
}

import { useEffect, useState } from 'react';
import { useMatchFeed } from './useMatchFeed.js';
import { announcement } from './format.js';
import { Header } from './components/Header.jsx';
import { ScoreHero } from './components/ScoreHero.jsx';
import { Feed } from './components/Feed.jsx';
import { Scorecard } from './components/Scorecard.jsx';
import { Tabs } from './components/Tabs.jsx';
import { EmptyState, ErrorState, LoadingState } from './components/States.jsx';

const MATCH_ID = 'demo';

export function App() {
  const { status, connection, match, error, retry } = useMatchFeed(MATCH_ID);
  return (
    <>
      <Header />
      <main>
        {status === 'loading' && <LoadingState />}
        {status === 'error' && <ErrorState message={error} onRetry={retry} />}
        {status === 'ready' && match.balls.length === 0 && <EmptyState />}
        {status === 'ready' && match.balls.length > 0 && <MatchScreen match={match} connection={connection} />}
      </main>
    </>
  );
}

function MatchScreen({ match, connection }) {
  const wide = useMediaQuery('(min-width: 900px)');
  const feed = <Feed balls={match.balls} />;
  const card = <Scorecard match={match} />;
  return (
    <div className="match">
      <ScoreHero match={match} connection={connection} />
      <Announcer ball={match.balls.at(-1)} oversPerInnings={match.oversPerInnings} />
      {wide ? (
        // Room for both side by side; on a phone they are tabs.
        <div className="columns">
          <section aria-labelledby="feed-title"><h2 id="feed-title">Ball by ball</h2>{feed}</section>
          <section aria-labelledby="card-title"><h2 id="card-title">Scorecard</h2>{card}</section>
        </div>
      ) : (
        <Tabs label="Match views" tabs={[
          { id: 'feed', label: 'Ball by ball', content: feed },
          { id: 'card', label: 'Scorecard', content: card },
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

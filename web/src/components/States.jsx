// What the screen shows when there is no score to show.

export function LoadingState() {
  return (
    <div className="match" role="status">
      <h1 className="sr-only">Loading the match</h1>
      <div className="skeleton skeleton-hero" />
      {[0, 1, 2, 3, 4].map((i) => <div key={i} className="skeleton skeleton-row" />)}
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="notice" role="alert">
      <h1>The match didn't load</h1>
      <p>{message}</p>
      <button className="button primary" onClick={onRetry}>Try again</button>
    </div>
  );
}

export function EmptyState() {
  return (
    <div className="notice" role="status">
      <h1>Waiting for the first ball</h1>
      <p>The score appears here as soon as play starts.</p>
    </div>
  );
}

// One panel is waiting or failed, while the rest of the match works.
export function PanelState({ what, failed, retry }) {
  if (!failed) return <p className="panel-state">Loading {what}…</p>;
  return (
    <div className="panel-state" role="status">
      <p>Couldn't load {what}.</p>
      <button type="button" className="button" onClick={retry}>Try again</button>
    </div>
  );
}

const when = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

// Opened without internet: be clear that this score is old.
export function OfflineNote({ savedAt }) {
  return (
    <p className="offline-note" role="status">
      <b>No connection.</b> This is the score from {when.format(savedAt)}. It updates when you're back online.
    </p>
  );
}

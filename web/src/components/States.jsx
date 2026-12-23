// What the screen shows when there is no score to show.

export function LoadingState() {
  return (
    <div className="match" role="status">
      <span className="sr-only">Loading the match</span>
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

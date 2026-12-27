import { useAuth } from '../auth.jsx';
import { useAlerts } from '../useAlerts.js';
import { PAGES } from '../useRoute.js';
import { AuthDialog } from './AuthDialog.jsx';

const ICONS = {
  live: 'M12 12h.01M8 8a6 6 0 0 0 0 8M16 8a6 6 0 0 1 0 8M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14',
  scorecard: 'M4 4h16v16H4zM4 10h16M10 10v10',
  balls: 'M4 6h16M4 12h16M4 18h10',
  predict: 'M4 19l6-7 4 4 6-9M15 7h5v5',
  chat: 'M4 5h16v11H9l-5 4z',
  ask: 'M12 21a9 9 0 1 0-9-9c0 2 .6 3.6 1.5 5L3 21zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.5M12 16h.01',
};

// The menu: down the left side on a computer, along the bottom on a phone.
export function Nav({ page, ball, matchId }) {
  const alerts = useAlerts(matchId);
  const { user, logout, asking, openLogin, closeLogin } = useAuth();
  return (
    <header className="side">
      <div className="side-top">
        <p className="brand"><img src="/favicon.svg" alt="" width="24" height="24" />Krikbuzz Live</p>
        {ball && page !== 'live' && (
          <a className="mini" href="#live"><span className="sr-only">Live score: </span>
            <b>{ball.battingTeam} {ball.score.runs}/{ball.score.wickets}</b><span>{ball.score.overs} overs</span>
          </a>
        )}
        <div className="account">
          {user && <span className="account-name">{user.name}</span>}
          {alerts.offered && (
            <button className="button quiet bell" data-on={alerts.on} disabled={alerts.busy} onClick={alerts.toggle}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 10a6 6 0 0 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7zM10 20.500a2.200 2.200 0 0 0 4 0" /></svg>
              <span>Wicket alerts {alerts.on ? 'on' : 'off'}</span>
            </button>
          )}
          <button className="button quiet" onClick={user ? logout : openLogin}>{user ? 'Log out' : 'Log in'}</button>
        </div>
      </div>
      <nav aria-label="Main">
        {PAGES.map(({ id, label }) => (
          <a key={id} href={`#${id}`} aria-current={id === page ? 'page' : undefined}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[id]} /></svg>{label}
          </a>
        ))}
      </nav>
      <p className="alert-note" role="status">{alerts.note}</p>
      {asking && <AuthDialog onClose={closeLogin} />}
    </header>
  );
}

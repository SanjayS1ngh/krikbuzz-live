import { useAuth } from '../auth.jsx';
import { AuthDialog } from './AuthDialog.jsx';

export function Header() {
  const { user, logout, asking, openLogin, closeLogin } = useAuth();
  return (
    <header className="topbar-wrap"><div className="topbar">
      <p className="brand"><img src="/favicon.svg" alt="" width="24" height="24" />Krikbuzz Live</p>
      {user ? (
        <div className="account">
          <span className="account-name">{user.name}</span>
          <button className="button quiet" onClick={logout}>Log out</button>
        </div>
      ) : (
        <button className="button quiet" onClick={openLogin}>Log in</button>
      )}
      {asking && <AuthDialog onClose={closeLogin} />}
    </div></header>
  );
}

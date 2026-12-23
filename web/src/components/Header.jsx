import { useState } from 'react';
import { useAuth } from '../auth.jsx';
import { AuthDialog } from './AuthDialog.jsx';

export function Header() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  return (
    <header className="topbar-wrap"><div className="topbar">
      <p className="brand"><img src="/favicon.svg" alt="" width="24" height="24" />Krikbuzz Live</p>
      {user ? (
        <div className="account">
          <span className="account-name">{user.name}</span>
          <button className="button quiet" onClick={logout}>Log out</button>
        </div>
      ) : (
        <button className="button quiet" onClick={() => setOpen(true)}>Log in</button>
      )}
      {open && <AuthDialog onClose={() => setOpen(false)} />}
    </div></header>
  );
}

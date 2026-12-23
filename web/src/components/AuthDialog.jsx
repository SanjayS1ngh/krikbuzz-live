import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth.jsx';

// Log in / sign up. A native <dialog> keeps keyboard focus inside and closes on Escape.
export function AuthDialog({ onClose }) {
  const { enter } = useAuth();
  const dialog = useRef(null);
  const [mode, setMode] = useState('login');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const signup = mode === 'signup';

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
    dialog.current.querySelector('input').focus(); // start typing at once, not on "Close"
  }, [mode]);

  async function submit(event) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError(null);
    try {
      await enter(mode, form);
      dialog.current.close(); // fires onClose
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  function switchMode() {
    setMode(signup ? 'login' : 'signup');
    setError(null);
  }

  return (
    <dialog ref={dialog} className="dialog" aria-labelledby="auth-title" onClose={onClose}>
      <div className="dialog-head">
        <h2 id="auth-title">{signup ? 'Create an account' : 'Log in'}</h2>
        <button type="button" className="button quiet" onClick={() => dialog.current.close()}>Close</button>
      </div>
      <form onSubmit={submit}>
        {signup && (
          <label>Name
            <input name="name" autoComplete="name" required maxLength={50} />
          </label>
        )}
        <label>Email
          <input name="email" type="email" autoComplete="email" required maxLength={254} />
        </label>
        <label>Password
          <input
            name="password"
            type="password"
            autoComplete={signup ? 'new-password' : 'current-password'}
            required
            minLength={signup ? 8 : undefined}
            maxLength={72}
            aria-describedby={signup ? 'password-hint' : undefined}
          />
        </label>
        {signup && <p id="password-hint" className="hint">At least 8 characters</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button primary" disabled={busy}>
          {busy ? 'One moment…' : signup ? 'Create account' : 'Log in'}
        </button>
      </form>
      <p className="switch">
        {signup ? 'Already have an account?' : 'New here?'}{' '}
        <button type="button" className="link" onClick={switchMode}>{signup ? 'Log in' : 'Create an account'}</button>
      </p>
    </dialog>
  );
}

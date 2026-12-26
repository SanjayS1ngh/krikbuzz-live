import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './api.js';

// Who is logged in. The token is kept in localStorage so a refresh stays logged in.
const TOKEN_KEY = 'krikbuzz.token';
const RETRY_MS = 5_000;
const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

// Private browsing can block storage; the app still works, you just log in again.
const storage = {
  get() { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } },
  set(token) { try { localStorage.setItem(TOKEN_KEY, token); } catch { /* not saved */ } },
  clear() { try { localStorage.removeItem(TOKEN_KEY); } catch { /* nothing to clear */ } },
};

export function AuthProvider({ children }) {
  const [token, setToken] = useState(storage.get);
  const [user, setUser] = useState(null);
  const [asking, setAsking] = useState(false); // is the log in box open?

  // On page load, ask the server who this token belongs to.
  useEffect(() => {
    if (!token || user) return;
    let stopped = false;
    let timer = null;
    function ask() {
      clearTimeout(timer);
      api('/auth/me', { token }).then(
        (data) => { if (!stopped) setUser(data.user); },
        (err) => {
          if (stopped) return;
          clearTimeout(timer);
          if (err.status !== 401) { // offline or a server hiccup: still logged in, so ask again
            timer = setTimeout(ask, RETRY_MS);
            return;
          }
          storage.clear();
          setToken(null);
        },
      );
    }
    ask();
    window.addEventListener('online', ask);
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener('online', ask);
    };
  }, [token, user]);

  const value = useMemo(() => {
    // path is 'signup' or 'login'; both answer { token, user }.
    async function enter(path, body) {
      const data = await api(`/auth/${path}`, { method: 'POST', body });
      storage.set(data.token);
      setToken(data.token);
      setUser(data.user);
    }
    return {
      token,
      user,
      enter,
      asking,
      openLogin: () => setAsking(true),
      closeLogin: () => setAsking(false),
      logout() {
        storage.clear();
        setToken(null);
        setUser(null);
      },
    };
  }, [token, user, asking]);

  return <AuthContext value={value}>{children}</AuthContext>;
}

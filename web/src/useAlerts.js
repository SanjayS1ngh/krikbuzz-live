import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

// Wicket alerts on this phone. They end by themselves after a few hours; `until` is kept
// here so the button shows the truth after a reload.
const KEY = 'krikbuzz.alertsUntil';
const supported = 'serviceWorker' in navigator && 'PushManager' in globalThis && 'Notification' in globalThis;
const onIphone = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const storage = {
  get() { try { return Number(localStorage.getItem(KEY)) || 0; } catch { return 0; } },
  set(at) { try { localStorage.setItem(KEY, String(at)); } catch { /* not remembered */ } },
};

export function useAlerts(matchId) {
  const [until, setUntil] = useState(storage.get);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null); // a short message for the fan
  const on = until > Date.now();

  const keep = useCallback((at) => { storage.set(at); setUntil(at); }, []);

  // The hours are over while the app is open: show the button as off.
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => keep(0), Math.min(until - Date.now(), 2 ** 31 - 1));
    return () => clearTimeout(timer);
  }, [on, until, keep]);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(null), 7000);
    return () => clearTimeout(timer);
  }, [note]);

  async function turnOn() {
    if (!supported) {
      return onIphone
        ? 'On iPhone, first add this app to your Home Screen (Share, then Add to Home Screen) and open it from there.'
        : "This browser can't show alerts.";
    }
    if (await Notification.requestPermission() !== 'granted') return 'Alerts are blocked. Allow notifications for this site in your browser settings.';
    const { publicKey } = await api(`/matches/${matchId}/alerts`);
    const worker = await ready();
    const subscription = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(publicKey) });
    const answer = await api(`/matches/${matchId}/alerts`, { method: 'POST', body: { subscription: subscription.toJSON() } });
    const end = new Date(answer.until).getTime();
    keep(end);
    const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(end);
    return `Wicket alerts are on until ${time}, at most one every 5 minutes.`;
  }

  async function turnOff() {
    keep(0);
    const subscription = await (await ready()).pushManager.getSubscription();
    if (subscription) {
      await subscription.unsubscribe(); // from here on nothing can arrive, whatever the server does
      await api(`/matches/${matchId}/alerts`, { method: 'DELETE', body: { endpoint: subscription.endpoint } }).catch(() => {});
    }
    return 'Wicket alerts are off.';
  }

  async function toggle() {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      setNote(await (on ? turnOff() : turnOn()));
    } catch (err) {
      setNote(err.status !== undefined ? err.message : "Alerts couldn't be changed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return { on, busy, note, toggle, offered: supported || onIphone };
}

// The service worker, or an error after a while: `ready` alone would wait forever if it never starts.
function ready() {
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise((_, reject) => { setTimeout(() => reject(new Error('no service worker')), 10_000); }),
  ]);
}

// The server's key, from text to the bytes that browsers want.
function bytes(base64url) {
  const text = atob(base64url.replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(text, (c) => c.charCodeAt(0));
}

// The last match seen, kept on the phone so the scorecard opens without internet.
// Change the key if the shape of the match state changes: old copies are then ignored.
const KEY = 'krikbuzz.match.1';

export function saveMatch(state, storage = globalThis.localStorage) {
  if (!state?.balls.length) return;
  try { storage.setItem(KEY, JSON.stringify({ at: Date.now(), state })); } catch { /* storage full or blocked */ }
}

// { at, state } or null
export function readMatch(storage = globalThis.localStorage) {
  try {
    const saved = JSON.parse(storage.getItem(KEY));
    return saved?.state?.balls?.length ? saved : null;
  } catch {
    return null;
  }
}

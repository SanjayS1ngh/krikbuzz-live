// Push services of the big browsers. We send requests to the address a browser gives us,
// so an unknown one is refused: otherwise anyone could make our server call any address.
const SERVICES = [
  /^fcm\.googleapis\.com$/, // Chrome, Edge on Android, Samsung
  /^([a-z0-9-]+\.)*push\.apple\.com$/, // Safari
  /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/, // Firefox
  /^([a-z0-9-]+\.)*notify\.windows\.com$/, // Edge on Windows
];

export function isPushAddress(value) {
  if (typeof value !== 'string' || value.length > 1000) return false;
  let url;
  try { url = new URL(value); } catch { return false; }
  return url.protocol === 'https:' && !url.port && !url.username && SERVICES.some((s) => s.test(url.hostname));
}

const isKey = (value, bytes) => typeof value === 'string' && /^[\w-]+={0,2}$/.test(value) && Buffer.from(value, 'base64url').length === bytes;

// What a browser's subscription looks like -> { endpoint, p256dh, auth }, or null if it isn't one.
export function readSubscription(value) {
  const { endpoint, keys } = value ?? {};
  if (!isPushAddress(endpoint) || !isKey(keys?.p256dh, 65) || !isKey(keys?.auth, 16)) return null;
  return { endpoint, p256dh: keys.p256dh, auth: keys.auth };
}

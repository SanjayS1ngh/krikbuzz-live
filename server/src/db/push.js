import { query } from './pool.js';

// All SQL for wicket alerts.

const MOST = 10_000; // subscriptions in all, so nobody can fill the database with them

// Returns when the alerts end, or null if there is no room. Someone already on the
// list can always renew, and alerts that have ended take no room.
export async function saveSubscription(matchId, { endpoint, p256dh, auth }, hours, most = MOST) {
  const { rows } = await query(
    `INSERT INTO push_subscriptions (endpoint, match_id, p256dh, auth, expires_at)
     SELECT $1, $2, $3, $4, now() + $5::float8 * interval '1 hour'
     WHERE EXISTS (SELECT 1 FROM push_subscriptions WHERE endpoint = $1)
        OR (SELECT count(*) FROM push_subscriptions WHERE expires_at > now()) < $6
     ON CONFLICT (endpoint) DO UPDATE
       SET match_id = $2, p256dh = $3, auth = $4, expires_at = now() + $5::float8 * interval '1 hour'
     RETURNING expires_at`,
    [endpoint, matchId, p256dh, auth, hours, most],
  );
  return rows[0]?.expires_at ?? null;
}

export async function deleteSubscription(endpoint) {
  await query('DELETE FROM push_subscriptions WHERE endpoint = $1', [endpoint]);
}

// Everyone who should hear about a wicket now. Marking them in the same step means
// nobody gets two alerts, even if two wickets fall quickly.
export async function claimDue(matchId, gapMs) {
  await query('DELETE FROM push_subscriptions WHERE expires_at <= now()');
  const { rows } = await query(
    `UPDATE push_subscriptions SET last_sent_at = now()
     WHERE match_id = $1 AND (last_sent_at IS NULL OR last_sent_at <= now() - $2 * interval '1 millisecond')
     RETURNING endpoint, p256dh, auth`,
    [matchId, gapMs],
  );
  return rows;
}

// Makes a value once. If two servers try together, both end up with the same one.
export async function valueOnce(name, make) {
  const read = async () => (await query('SELECT value FROM server_values WHERE name = $1', [name])).rows[0]?.value;
  const known = await read();
  if (known) return known;
  await query('INSERT INTO server_values (name, value) VALUES ($1, $2) ON CONFLICT DO NOTHING', [name, make()]);
  return read();
}

import { getPool } from '../db/pool.js';

// Leader election with a Postgres advisory lock.
// Only the server instance holding the lock runs the simulator, so even with
// two instances (G1) there is exactly one source of balls and seq never clashes.
// The lock belongs to one database connection: if that instance crashes, the
// connection drops, Postgres frees the lock, and another instance takes over.
export function startLeaderElection({ lockId, onElected, onLost, retryMs = 5000 }) {
  let stopped = false;
  let client = null;

  function retryLater() {
    if (!stopped) setTimeout(attempt, retryMs).unref();
  }

  async function attempt() {
    if (stopped) return;
    // This try's own connection. `client` is the leader's, so a slow old try can see that it
    // no longer leads, and never touches a newer one's lock.
    let mine = null;
    let led = false;
    let ended = false; // each try ends once, and starts the next one once
    function end(err) {
      if (ended) return;
      ended = true;
      if (stopped && led) return; // stop() hands the leader's connection back
      if (client === mine) client = null;
      mine?.release(err);
      retryLater();
    }
    try {
      mine = await getPool().connect();
      const { rows } = await mine.query('SELECT pg_try_advisory_lock($1) AS ok', [lockId]);
      if (stopped) return mine.release(true); // closing the connection frees the lock
      if (!rows[0].ok) return end(); // someone else is leader: hand the connection back, try again later
      client = mine;
      led = true;
      // We are leader. If our connection dies we lose the lock, so stop leading.
      mine.on('error', (err) => {
        if (client !== mine) return;
        console.error('Leader connection lost:', err.message);
        onLost();
        end(err);
      });
      // Anything slow in there must ask isLeader() before it starts to work.
      await onElected(() => !stopped && client === mine);
    } catch (err) {
      console.error('Leader election failed:', err.message);
      end(err);
    }
  }

  attempt();

  return {
    async stop() {
      stopped = true;
      if (client) {
        await client.query('SELECT pg_advisory_unlock($1)', [lockId]).catch(() => {});
        client.release();
        client = null;
      }
    },
  };
}

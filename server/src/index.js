import { startCommentary } from './ai/commentary.js';
import { startSummaries } from './ai/summary.js';
import { createApp } from './app.js';
import { startCleanUp } from './db/cleanUp.js';
import { migrate } from './db/migrate.js';
import { closePool } from './db/pool.js';
import { seedAdmin } from './auth/seedAdmin.js';
import { config } from './config.js';
import { Simulator, simulators } from './sim/simulator.js';
import { startWicketAlerts } from './push/alerts.js';
import { startLeaderElection } from './sim/leader.js';
import { attachHub } from './ws/hub.js';

// Railway (and most hosts) tell us which port to use via PORT.
const PORT = Number(process.env.PORT) || 3000;
const SIMULATOR_LOCK_ID = 727002;

async function main() {
  // Make sure the database tables exist before accepting any request.
  await migrate();
  await seedAdmin();

  const app = createApp();
  const server = app.listen(PORT, () => {
    console.log(`Krikbuzz server listening on http://localhost:${PORT}`);
  });

  // WebSockets share the same port: /ws upgrades the HTTP connection.
  const hub = attachHub(server);
  startCommentary({ watching: hub.watching });
  startSummaries({ watching: hub.watching });
  startWicketAlerts();
  startCleanUp();

  // Only the instance that wins the lock runs the demo match simulator.
  let election = null;
  if (config.simulatorEnabled) {
    election = startLeaderElection({
      lockId: SIMULATOR_LOCK_ID,
      retryMs: 1000, // take over within a second or so when the old leader stops
      onElected: async () => {
        const sim = new Simulator({
          matchId: 'demo',
          intervalMs: config.ballIntervalMs,
          oversPerInnings: config.oversPerInnings,
        });
        await sim.init();
        simulators.set('demo', sim);
        sim.start();
        console.log(`Simulator leader: demo match running from seq ${sim.seq}`);
      },
      onLost: () => {
        simulators.get('demo')?.stop();
        simulators.delete('demo');
      },
    });
  }

  // On deploy Railway sends SIGTERM to the old instance. Stop bowling and
  // release the lock straight away so the new instance takes over quickly.
  process.on('SIGTERM', async () => {
    console.log('SIGTERM: shutting down');
    for (const sim of simulators.values()) sim.stop();
    await election?.stop();
    hub.close(); // tells every fan to reconnect; they resume from their last seq
    server.close();
    await closePool();
    process.exit(0);
  });
}

main().catch((err) => {
  // If the database is unreachable, crash loudly: Railway restarts us.
  console.error('Failed to start:', err);
  process.exit(1);
});

import { createApp } from './app.js';
import { migrate } from './db/migrate.js';
import { seedAdmin } from './auth/seedAdmin.js';

// Railway (and most hosts) tell us which port to use via PORT.
const PORT = Number(process.env.PORT) || 3000;

async function main() {
  // Make sure the database tables exist before accepting any request.
  await migrate();
  await seedAdmin();

  const app = createApp();
  app.listen(PORT, () => {
    console.log(`Krikbuzz server listening on http://localhost:${PORT}`);
  });
}

main().catch((err) => {
  // If the database is unreachable, crash loudly: Railway restarts us.
  console.error('Failed to start:', err);
  process.exit(1);
});

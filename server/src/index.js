import { createApp } from './app.js';

// Railway (and most hosts) tell us which port to use via PORT.
const PORT = Number(process.env.PORT) || 3000;

const app = createApp();

app.listen(PORT, () => {
  console.log(`Krikbuzz server listening on http://localhost:${PORT}`);
});

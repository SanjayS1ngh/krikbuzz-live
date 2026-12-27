import { fileURLToPath } from 'node:url';
import express from 'express';
import { aiRouter } from './routes/ai.js';
import { alertsRouter } from './routes/alerts.js';
import { authRouter } from './routes/auth.js';
import { chatRouter } from './routes/chat.js';
import { matchesRouter } from './routes/matches.js';
import { predictionsRouter } from './routes/predictions.js';

// The built React app (npm run build in web/). Same address as the API, so no CORS.
const WEB_DIST = fileURLToPath(new URL('../../web/dist', import.meta.url));

// Builds the Express app without starting it.
// Keeping this separate from index.js lets tests import the app
// and send requests to it without opening a real network port.
export function createApp() {
  const app = express();
  app.set('trust proxy', 1); // Railway's proxy is in front of us

  // Parse JSON request bodies into req.body (max 10 KB: no huge payloads).
  app.use(express.json({ limit: '10kb' }));

  // Contract: GET /api/health -> { "status": "ok" }
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/matches', matchesRouter);
  app.use('/api/matches/:id', predictionsRouter);
  app.use('/api/matches/:id', chatRouter);
  app.use('/api/matches/:id', aiRouter);
  app.use('/api/matches/:id', alertsRouter);

  // Unknown /api route -> JSON 404 (instead of Express's HTML page).
  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  // The web app. Files in /assets have a hash in their name, so browsers can keep
  // them forever; index.html must be re-checked so a new deploy shows up at once.
  app.use('/assets', express.static(`${WEB_DIST}/assets`, { immutable: true, maxAge: '1y', fallthrough: false }));
  app.use(express.static(WEB_DIST));

  // Error handler: Express 5 sends errors thrown in async routes here.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    // Errors like malformed JSON carry their own 4xx status.
    const status = err.status && err.status < 500 ? err.status : 500;
    if (status === 500) console.error(err);
    res.status(status).json({ error: status === 500 ? 'Internal server error' : err.message });
  });

  return app;
}

import express from 'express';

// Builds the Express app without starting it.
// Keeping this separate from index.js lets tests import the app
// and send requests to it without opening a real network port.
export function createApp() {
  const app = express();

  // Parse JSON request bodies into req.body.
  app.use(express.json());

  // Contract: GET /api/health -> { "status": "ok" }
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok' });
  });

  return app;
}

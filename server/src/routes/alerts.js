import { Router } from 'express';
import { alertLimit } from '../auth/limits.js';
import { config } from '../config.js';
import { deleteSubscription, saveSubscription } from '../db/push.js';
import { pushKeys } from '../push/keys.js';
import { isPushAddress, readSubscription } from '../push/subscription.js';
import { loadMatch } from './loadMatch.js';

// Mounted at /api/matches/:id. Wicket alerts need no login: the browser's own
// permission question is what protects the fan.
export const alertsRouter = Router({ mergeParams: true });

// GET /api/matches/:id/alerts -> { publicKey }, which the browser needs to subscribe
alertsRouter.get('/alerts', loadMatch, async (req, res) => {
  res.json({ publicKey: (await pushKeys()).publicKey });
});

// POST /api/matches/:id/alerts {subscription} -> 201 { until }
alertsRouter.post('/alerts', alertLimit, loadMatch, async (req, res) => {
  const subscription = readSubscription(req.body?.subscription);
  if (!subscription) return res.status(400).json({ error: "That isn't a push subscription we can use" });
  const until = await saveSubscription(req.match.id, subscription, config.pushHours);
  if (!until) return res.status(503).json({ error: 'Too many fans have alerts on right now. Try again later' });
  res.status(201).json({ until });
});

// DELETE /api/matches/:id/alerts {endpoint} -> 204. Only the browser itself knows its endpoint.
alertsRouter.delete('/alerts', alertLimit, async (req, res) => {
  if (!isPushAddress(req.body?.endpoint)) return res.status(400).json({ error: 'endpoint is missing' });
  await deleteSubscription(req.body.endpoint);
  res.status(204).end();
});

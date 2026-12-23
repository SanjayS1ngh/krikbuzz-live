import { Router } from 'express';
import { requireAuth } from '../auth/middleware.js';
import { config } from '../config.js';
import { BUCKETS } from '../cricket/predictions.js';
import { leaderboard, predictionsOf, savePrediction, standingOf } from '../db/predictions.js';
import { loadMatch } from './loadMatch.js';

// Mounted at /api/matches/:id (mergeParams lets these routes see :id).
export const predictionsRouter = Router({ mergeParams: true });

const isCount = (n) => Number.isInteger(n) && n >= 1 && n <= 1_000_000;

// Contract: POST /api/matches/:id/predictions {innings, over, bucket}
predictionsRouter.post('/predictions', requireAuth, loadMatch, async (req, res) => {
  const { innings, over, bucket } = req.body ?? {};
  if (!isCount(innings) || !isCount(over)) {
    return res.status(400).json({ error: 'innings and over must be whole numbers, 1 or more' });
  }
  if (!BUCKETS.includes(bucket)) {
    return res.status(400).json({ error: `bucket must be one of: ${BUCKETS.join(', ')}` });
  }

  const { prediction, error, open } = await savePrediction({
    matchId: req.match.id, userId: req.user.id, innings, over, bucket, oversPerInnings: config.oversPerInnings,
  });
  if (error) {
    const message = {
      locked: 'Predictions for this over are locked: it has already started',
      'not-open': `Not open yet: right now you can predict innings ${open.innings}, over ${open.over}`,
      duplicate: 'You already predicted this over',
    }[error];
    return res.status(409).json({ error: message, code: error, open });
  }
  res.status(201).json({ prediction });
});

// GET /api/matches/:id/predictions -> my latest guesses, and where I stand
predictionsRouter.get('/predictions', requireAuth, loadMatch, async (req, res) => {
  const [predictions, me] = await Promise.all([
    predictionsOf(req.match.id, req.user.id),
    standingOf(req.match.id, req.user.id),
  ]);
  res.json({ predictions, me });
});

// Contract: GET /api/matches/:id/leaderboard
predictionsRouter.get('/leaderboard', loadMatch, async (req, res) => {
  res.json({ leaderboard: await leaderboard(req.match.id) });
});

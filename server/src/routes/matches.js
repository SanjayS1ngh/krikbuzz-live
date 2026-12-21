import { Router } from 'express';
import { requireAuth, requireRole } from '../auth/middleware.js';

export const matchesRouter = Router();

// POST /api/matches/:id/simulate is admin only (contract).
// The guard is real now; the simulator behind it arrives with M2.
// Fan -> 403, no token -> 401, admin -> 501 until the simulator exists.
matchesRouter.post('/:id/simulate', requireAuth, requireRole('admin'), (req, res) => {
  res.status(501).json({ error: 'Simulator not implemented yet' });
});

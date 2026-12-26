import { Router } from 'express';
import { requireAuth, requireRole } from '../auth/middleware.js';
import {
  ballsSince, inningsBalls, inningsStartSeq, lastBall, listMatches, publicBall,
} from '../db/balls.js';
import { replayInnings } from '../cricket/replay.js';
import { oversString } from '../cricket/engine.js';
import { nextOver } from '../cricket/predictions.js';
import { TEAMS } from '../cricket/teams.js';
import { simulators } from '../sim/simulator.js';
import { config } from '../config.js';
import { loadMatch } from './loadMatch.js';
import { wholeNumber } from './wholeNumber.js';

export const matchesRouter = Router();

function teamInfo(code) {
  return { code, name: TEAMS[code]?.name ?? code };
}

function matchSummary(match, last) {
  const current = last ? publicBall(last) : null;
  return {
    id: match.id,
    title: match.title,
    teams: [teamInfo(match.team_a), teamInfo(match.team_b)],
    live: true,
    oversPerInnings: config.oversPerInnings,
    lastSeq: last ? last.seq : 0,
    current,
    predictNext: nextOver(current, config.oversPerInnings), // the over fans can predict now
  };
}

// Contract: GET /api/matches
matchesRouter.get('/', async (req, res) => {
  const matches = await listMatches();
  const out = [];
  for (const m of matches) out.push(matchSummary(m, await lastBall(m.id)));
  res.json({ matches: out });
});

// GET /api/matches/:id -> match, the latest ball (score) and the current scorecard
matchesRouter.get('/:id', loadMatch, async (req, res) => {
  const last = await lastBall(req.match.id);
  const scorecard = last ? buildScorecard(await inningsBalls(req.match.id, last.innings)) : null;
  // Where the current game began. The web app loads the balls from here, so it
  // can show both innings and work out every batter's and bowler's figures.
  const firstInnings = last && (last.innings % 2 === 1 ? last.innings : last.innings - 1);
  const gameStartSeq = last ? await inningsStartSeq(req.match.id, firstInnings) : null;
  res.json({ match: { ...matchSummary(req.match, last), gameStartSeq }, scorecard });
});

// Contract: GET /api/matches/:id/balls?since=<seq> -> { balls: [...] }
// Every ball with seq greater than `since`, in order. A reconnecting fan sends
// the last seq it saw and gets exactly what it missed.
matchesRouter.get('/:id/balls', loadMatch, async (req, res) => {
  const since = wholeNumber(req.query.since, { min: 0, fallback: 0 });
  if (since === null) return res.status(400).json({ error: 'since must be a whole number, 0 or more' });
  const limit = wholeNumber(req.query.limit, { min: 1, fallback: 1000 });
  if (limit === null) return res.status(400).json({ error: 'limit must be a whole number, 1 or more' });
  const { rows, hasMore } = await ballsSince(req.match.id, since, Math.min(limit, 5000));
  res.json({ balls: rows.map(publicBall), hasMore });
});

// Contract: POST /api/matches/:id/simulate is admin only.
// Bowls one ball right now. Optional body { delivery: { runsBat, extraType, extraRuns, wicket } }
// forces the outcome, e.g. { "delivery": { "runsBat": 6 } } for a demo six.
matchesRouter.post('/:id/simulate', requireAuth, requireRole('admin'), loadMatch, async (req, res) => {
  const sim = simulators.get(req.match.id);
  if (!sim) {
    return res.status(503).json({ error: 'The simulator for this match is not running on this server' });
  }
  const forced = req.body?.delivery;
  if (forced !== undefined) {
    const error = validateDelivery(forced);
    if (error) return res.status(400).json({ error });
  }
  const ball = await sim.step(forced);
  res.status(201).json({ ball });
});

function validateDelivery(d) {
  if (typeof d !== 'object' || d === null) return 'delivery must be an object';
  const { runsBat = 0, extraType = null, extraRuns = 0, wicket = null } = d;
  if (![0, 1, 2, 3, 4, 6].includes(runsBat)) return 'runsBat must be 0, 1, 2, 3, 4 or 6';
  if (![null, 'wide', 'noball', 'bye', 'legbye'].includes(extraType)) return 'invalid extraType';
  if (!Number.isInteger(extraRuns) || extraRuns < 0 || extraRuns > 5) return 'extraRuns must be 0-5';
  if ((extraType === 'wide' || extraType === 'noball') && extraRuns < 1) return 'wides and no-balls add at least 1 extra';
  if (![null, 'bowled', 'caught', 'lbw', 'stumped'].includes(wicket)) return 'invalid wicket';
  return null;
}

// Batting and bowling figures for one innings, rebuilt from its balls with the
// same rules engine the simulator uses, so the numbers always agree.
function buildScorecard(rows) {
  const state = replayInnings(rows, config.oversPerInnings);
  if (!state) return null;
  return {
    innings: state.innings,
    battingTeam: teamInfo(state.battingTeam),
    bowlingTeam: teamInfo(state.bowlingTeam),
    runs: state.runs,
    wickets: state.wickets,
    overs: oversString(state.legalBalls),
    target: state.target,
    striker: state.striker,
    nonStriker: state.nonStriker,
    batters: Object.entries(state.batters).map(([name, b]) => ({ name, ...b })),
    bowlers: Object.entries(state.bowlers).map(([name, b]) => ({ name, overs: oversString(b.balls), ...b })),
    complete: state.complete,
  };
}

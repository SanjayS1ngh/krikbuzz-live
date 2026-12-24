import { Router } from 'express';
import { requireAuth } from '../auth/middleware.js';
import { moderate } from '../chat/moderate.js';
import { cleanText, lengthOf, MAX_LENGTH } from '../chat/rules.js';
import { config } from '../config.js';
import { finishMessage, recentMessages, reserveMessage } from '../db/chat.js';
import { bus } from '../events.js';
import { loadMatch } from './loadMatch.js';

// Mounted at /api/matches/:id (mergeParams lets these routes see :id).
export const chatRouter = Router({ mergeParams: true });

const REFUSED = {
  link: "Links aren't allowed in the chat",
  'personal-info': "Don't share phone numbers or other private details here",
  spam: 'That looks like spam',
};

// GET /api/matches/:id/chat -> the latest messages, oldest first. Anyone can read.
chatRouter.get('/chat', loadMatch, async (req, res) => {
  res.json({ messages: await recentMessages(req.match.id) });
});

// POST /api/matches/:id/chat {text} -> 201 { message }
// 429 = sending too fast, 422 = refused by moderation.
chatRouter.post('/chat', requireAuth, loadMatch, async (req, res) => {
  const text = cleanText(req.body?.text);
  if (!text) return res.status(400).json({ error: 'Write a message first' });
  if (lengthOf(text) > MAX_LENGTH) {
    return res.status(400).json({ error: `Messages can be at most ${MAX_LENGTH} characters` });
  }

  // The limit comes before the AI, so spamming can't run up AI requests.
  const { id, retryAfterMs } = await reserveMessage({
    matchId: req.match.id, userId: req.user.id, body: text, limit: config.chatLimit, windowMs: config.chatWindowMs,
  });
  if (retryAfterMs) {
    const retryAfter = Math.ceil(retryAfterMs / 1000);
    res.set('Retry-After', String(retryAfter));
    return res.status(429).json({
      error: `You're sending messages too fast. Try again in ${retryAfter} s`, code: 'rate-limited', retryAfter,
    });
  }

  const verdict = await moderate(text);
  const message = await finishMessage(id, verdict);
  if (!verdict.allowed) {
    return res.status(422).json({
      error: REFUSED[verdict.reason] ?? 'Keep it friendly: that message was not sent',
      code: 'blocked',
      reason: verdict.reason,
    });
  }
  bus.emit('broadcast', { type: 'chat', matchId: req.match.id, message });
  res.status(201).json({ message });
});

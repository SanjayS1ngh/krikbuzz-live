// Settings that can be changed with environment variables (Railway Variables).

export const config = {
  // Time between simulated balls. The contract needs at least one ball every
  // 3 seconds; 2.5 s leaves room for a slow database write.
  ballIntervalMs: Number(process.env.BALL_INTERVAL_MS) || 2500,
  // Overs per innings for the demo match (20 = T20, about 6 minutes per innings).
  oversPerInnings: Number(process.env.OVERS_PER_INNINGS) || 20,
  // Set SIMULATOR=off to run a server without the ball simulator.
  simulatorEnabled: process.env.SIMULATOR !== 'off',
  // Fan chat: at most chatLimit messages per fan in any chatWindowMs.
  chatLimit: Number(process.env.CHAT_LIMIT) || 5,
  chatWindowMs: Number(process.env.CHAT_WINDOW_MS) || 10_000,
  // AI moderation. A fan waits for the answer, so give up quickly and use the rules.
  moderationModel: process.env.MODERATION_MODEL || 'openai/gpt-oss-20b',
  moderationTimeoutMs: 3000,
  // AI commentary: one request per gap, covering every ball since the last one.
  // One request per ball would be 24 a minute, more than Groq's smaller plans allow.
  commentaryModel: process.env.COMMENTARY_MODEL || 'openai/gpt-oss-20b',
  commentaryGapMs: Number(process.env.COMMENTARY_GAP_MS) || 12_000,
  // Ask the match: at most askLimit questions per fan in any askWindowMs.
  askModel: process.env.ASK_MODEL || 'openai/gpt-oss-120b',
  askLimit: Number(process.env.ASK_LIMIT) || 5,
  askWindowMs: Number(process.env.ASK_WINDOW_MS) || 60_000,
};

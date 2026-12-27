// Settings that can be changed with environment variables (Railway Variables).

const LARGE = 'openai/gpt-oss-120b';
const SMALL = 'openai/gpt-oss-20b';
const models = (list, standard) => list?.split(',').map((m) => m.trim()).filter(Boolean) ?? standard;

export const config = {
  // Time between simulated balls. The contract needs at least one ball every
  // 3 seconds; 2.5 s leaves room for a slow database write.
  ballIntervalMs: Number(process.env.BALL_INTERVAL_MS) || 2500,
  // Overs per innings for the demo match (20 = T20, about 6 minutes per innings).
  oversPerInnings: Number(process.env.OVERS_PER_INNINGS) || 20,
  // Set SIMULATOR=off to run a server without the ball simulator.
  simulatorEnabled: process.env.SIMULATOR !== 'off',
  // Old balls are removed so the disk doesn't fill up: about 7 days are kept (about 90 MB).
  // KEEP_BALLS=0 keeps every ball for ever.
  keepBalls: process.env.KEEP_BALLS === undefined ? 240_000 : Math.max(Number(process.env.KEEP_BALLS) || 0, 0),
  // Tries allowed per 15 minutes (see auth/limits.js).
  loginFails: Number(process.env.LOGIN_FAILS) || 10, // wrong passwords for one account, from one address
  loginFailsPerAddress: Number(process.env.LOGIN_FAILS_PER_ADDRESS) || 200,
  signupLimit: Number(process.env.SIGNUP_LIMIT) || 200,
  // Wicket alerts: at most one per gap for each phone, and they end after some hours.
  pushGapMs: Number(process.env.PUSH_GAP_MS) || 5 * 60_000,
  pushHours: Number(process.env.PUSH_HOURS) || 3,
  publicUrl: process.env.PUBLIC_URL || 'https://server-production-057d89c0.up.railway.app', // push services want to know who sends
  // Fan chat: at most chatLimit messages per fan in any chatWindowMs.
  chatLimit: Number(process.env.CHAT_LIMIT) || 5,
  chatWindowMs: Number(process.env.CHAT_WINDOW_MS) || 10_000,
  // AI models, first choice first. Each has its own daily limit at Groq, so what fans
  // wait for (moderation, Ask) starts on a different model than commentary.
  // A fan waits for moderation, so give up quickly and use the rules.
  moderationModels: models(process.env.MODERATION_MODELS, [LARGE, SMALL]),
  moderationTimeoutMs: 3000,
  // Commentary: big moments get a fresh AI line, at most one per gap. Every other ball
  // gets a line the AI wrote earlier (see ai/phrases.js).
  commentaryModels: models(process.env.COMMENTARY_MODELS, [SMALL]),
  commentaryGapMs: Number(process.env.COMMENTARY_GAP_MS) || 10 * 60_000,
  // Innings summaries: at most one from the AI per gap, about every second innings. The large
  // model is only the backup, because moderation and Ask depend on it.
  summaryModels: models(process.env.SUMMARY_MODELS, [SMALL, LARGE]),
  summaryGapMs: Number(process.env.SUMMARY_GAP_MS) || 10 * 60_000,
  phraseModels: models(process.env.PHRASE_MODELS, [LARGE, SMALL]),
  // Ask the match: at most askLimit questions per fan in any askWindowMs.
  askModels: models(process.env.ASK_MODELS, [LARGE, SMALL]),
  askLimit: Number(process.env.ASK_LIMIT) || 5,
  askWindowMs: Number(process.env.ASK_WINDOW_MS) || 60_000,
};

// Settings that can be changed with environment variables (Railway Variables).

export const config = {
  // Time between simulated balls. The contract needs at least one ball every
  // 3 seconds; 2.5 s leaves room for a slow database write.
  ballIntervalMs: Number(process.env.BALL_INTERVAL_MS) || 2500,
  // Overs per innings for the demo match (20 = T20, about 6 minutes per innings).
  oversPerInnings: Number(process.env.OVERS_PER_INNINGS) || 20,
  // Set SIMULATOR=off to run a server without the ball simulator.
  simulatorEnabled: process.env.SIMULATOR !== 'off',
};

import { config } from '../config.js';
import { query } from './pool.js';

// Keeps the database from filling its disk. The demo match adds about 35,000 balls
// (12 MB) a day and never stops, so the oldest balls and their commentary are removed.
//
// The newest keepBalls of each match stay, and always the whole current game, so the
// score, the scorecard and a fan's replay never miss anything.

const AT_ONCE = 2000; // rows per step: short steps can't hold up the live match
const EVERY_MS = 60 * 60_000;

// Returns how many balls were removed. keep = 0 keeps everything.
export async function cleanUp({ keep = config.keepBalls, atOnce = AT_ONCE } = {}) {
  if (keep === 0) return 0;
  const { rows: matches } = await query(
    `SELECT match_id AS id, max(seq) AS last, max(innings) AS innings FROM balls GROUP BY match_id`,
  );
  let removed = 0;
  for (const { id, last, innings } of matches) {
    const firstInnings = innings % 2 === 1 ? innings : innings - 1; // where the current game began
    const { rows: [{ start }] } = await query('SELECT min(seq) AS start FROM balls WHERE match_id = $1 AND innings >= $2', [id, firstInnings]);
    const before = Math.min(last - keep + 1, start); // remove every seq below this one
    for (;;) {
      const { rows: [{ upTo }] } = await query(
        `SELECT max(seq) AS "upTo" FROM (SELECT seq FROM balls WHERE match_id = $1 AND seq < $2 ORDER BY seq LIMIT $3) old`,
        [id, before, atOnce],
      );
      if (upTo === null) break;
      // Commentary first, because it points at its ball.
      await query('DELETE FROM commentary WHERE match_id = $1 AND seq <= $2', [id, upTo]);
      removed += (await query('DELETE FROM balls WHERE match_id = $1 AND seq <= $2', [id, upTo])).rowCount;
    }
  }
  return removed;
}

// Once at the start and then every hour. A failure is only logged: the next hour tries again.
export function startCleanUp() {
  async function run() {
    try {
      const removed = await cleanUp();
      if (removed > 0) console.log(`Clean-up: removed ${removed} old balls`);
    } catch (err) {
      console.error('Clean-up failed:', err.message);
    }
  }
  run();
  const timer = setInterval(run, EVERY_MS);
  timer.unref();
  return () => clearInterval(timer);
}

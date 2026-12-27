import { query } from './pool.js';

// All SQL for the innings summaries.

export async function saveSummary(matchId, innings, { text, highlights, by }) {
  const { rows } = await query(
    `INSERT INTO summaries (match_id, innings, body, highlights, written_by) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT DO NOTHING RETURNING *`,
    [matchId, innings, text, highlights, by],
  );
  return rows[0] ? publicSummary(rows[0]) : null;
}

export async function recentSummaries(matchId, limit = 4) {
  const { rows } = await query('SELECT * FROM summaries WHERE match_id = $1 ORDER BY innings DESC LIMIT $2', [matchId, limit]);
  return rows.map(publicSummary);
}

const publicSummary = (row) => ({ innings: row.innings, text: row.body, highlights: row.highlights, by: row.written_by });

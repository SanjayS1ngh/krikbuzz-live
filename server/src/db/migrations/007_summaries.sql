-- A short summary and three highlights for every finished innings.
CREATE TABLE summaries (
  match_id   TEXT NOT NULL REFERENCES matches(id),
  innings    INTEGER NOT NULL,
  body       TEXT NOT NULL,
  highlights TEXT[] NOT NULL,
  written_by TEXT NOT NULL CHECK (written_by IN ('ai', 'template')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, innings)
);

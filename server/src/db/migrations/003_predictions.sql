-- A fan's guess of how many runs one over will bring.
CREATE TABLE predictions (
  id          SERIAL PRIMARY KEY,
  match_id    TEXT NOT NULL REFERENCES matches(id),
  user_id     INTEGER NOT NULL REFERENCES users(id),
  innings     INTEGER NOT NULL,
  over_number INTEGER NOT NULL,
  bucket      TEXT NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
  over_runs   INTEGER,                       -- what the over really brought; NULL until it ends
  points      INTEGER,                       -- 10, 3 or 0; NULL until the over ends
  void        BOOLEAN NOT NULL DEFAULT false, -- the innings ended before this over was bowled
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (match_id, user_id, innings, over_number)  -- one guess per fan per over
);

-- Scoring an over: every guess for that over.
CREATE INDEX predictions_over ON predictions (match_id, innings, over_number);

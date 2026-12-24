-- One line of commentary per over.
CREATE TABLE commentary (
  match_id    TEXT NOT NULL REFERENCES matches(id),
  innings     INTEGER NOT NULL,
  over_number INTEGER NOT NULL,
  body        TEXT NOT NULL,
  written_by  TEXT NOT NULL CHECK (written_by IN ('ai', 'template')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, innings, over_number)
);

-- "Ask the match": every question, for the rate limit and to see what fans ask.
CREATE TABLE questions (
  id         SERIAL PRIMARY KEY,
  match_id   TEXT NOT NULL REFERENCES matches(id),
  user_id    INTEGER NOT NULL REFERENCES users(id),
  question   TEXT NOT NULL,
  answer     TEXT,                            -- NULL if the AI couldn't answer
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX questions_user_recent ON questions (user_id, created_at DESC);

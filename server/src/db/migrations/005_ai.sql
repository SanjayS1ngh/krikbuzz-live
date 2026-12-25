-- The AI's line for a ball. Balls without one get a plain line from our own code
-- when they are read, so only the AI's words need storing.
CREATE TABLE commentary (
  match_id   TEXT NOT NULL,
  seq        INTEGER NOT NULL,
  body       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, seq),
  FOREIGN KEY (match_id, seq) REFERENCES balls (match_id, seq)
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

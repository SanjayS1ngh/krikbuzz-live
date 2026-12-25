-- Commentary lines written by the AI, one set for each kind of ball, with
-- {batter} and {bowler} where the names go. Written once, used for every ball.
CREATE TABLE phrases (
  id         SERIAL PRIMARY KEY,
  kind       TEXT NOT NULL,
  body       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (kind, body)
);

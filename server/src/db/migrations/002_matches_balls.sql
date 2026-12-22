-- Matches fans can follow. "demo" is the always-live simulated match.
CREATE TABLE matches (
  id         TEXT PRIMARY KEY,
  title      TEXT NOT NULL,
  team_a     TEXT NOT NULL,   -- team code, see src/cricket/teams.js
  team_b     TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO matches (id, title, team_a, team_b)
VALUES ('demo', 'Mumbai Mavericks vs Chennai Chargers (always live)', 'MUM', 'CHE');

-- Every delivery, in order. seq is the per-match sequence number that fans use
-- to catch up: "give me every ball after seq N". It only ever goes up, even
-- when the demo match loops into a new game.
CREATE TABLE balls (
  match_id         TEXT NOT NULL REFERENCES matches(id),
  seq              INTEGER NOT NULL,
  innings          INTEGER NOT NULL,          -- 1, 2, 3, ... (2 innings per game)
  over_number      INTEGER NOT NULL,          -- counted from 1
  ball_in_over     INTEGER NOT NULL,          -- legal-ball position in the over
  is_legal         BOOLEAN NOT NULL,          -- false for wides and no-balls
  batting_team     TEXT NOT NULL,
  bowling_team     TEXT NOT NULL,
  batter           TEXT NOT NULL,             -- the striker who faced it
  non_striker      TEXT NOT NULL,
  bowler           TEXT NOT NULL,
  runs_bat         INTEGER NOT NULL,
  extras           INTEGER NOT NULL,
  extra_type       TEXT CHECK (extra_type IN ('wide', 'noball', 'bye', 'legbye')),
  wicket           TEXT,                      -- how the batter was out, or NULL
  dismissed        TEXT,
  -- Score AFTER this ball, so the scoreboard is one row read, correct to the ball.
  total_runs       INTEGER NOT NULL,
  total_wickets    INTEGER NOT NULL,
  legal_balls      INTEGER NOT NULL,
  target           INTEGER,
  innings_complete BOOLEAN NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, seq)                 -- no two balls share a seq
);

-- Fast lookups of one innings (scorecard, rebuilding state after a restart).
CREATE INDEX balls_match_innings ON balls (match_id, innings, seq);

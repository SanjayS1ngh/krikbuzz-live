-- Fan chat. Every attempt is stored, also the refused ones: they count towards
-- the rate limit, and they are the record of what moderation did.
CREATE TABLE chat_messages (
  id           SERIAL PRIMARY KEY,
  match_id     TEXT NOT NULL REFERENCES matches(id),
  user_id      INTEGER NOT NULL REFERENCES users(id),
  body         TEXT NOT NULL,
  -- pending: being checked. Only 'visible' messages are ever sent to fans.
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'visible', 'blocked')),
  reason       TEXT,                          -- why it was blocked
  moderated_by TEXT CHECK (moderated_by IN ('rules', 'ai')),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

-- The latest messages of a match.
CREATE INDEX chat_visible ON chat_messages (match_id, id DESC) WHERE status = 'visible';
-- The rate limit: one fan's recent attempts.
CREATE INDEX chat_user_recent ON chat_messages (user_id, created_at DESC);

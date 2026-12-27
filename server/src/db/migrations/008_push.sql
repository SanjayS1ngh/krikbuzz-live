-- Browsers that asked for wicket alerts. The endpoint is a secret address that the
-- browser's own push service gave us. Alerts end by themselves at expires_at.
CREATE TABLE push_subscriptions (
  endpoint     TEXT PRIMARY KEY,
  match_id     TEXT NOT NULL REFERENCES matches(id),
  p256dh       TEXT NOT NULL,   -- the browser's public key: only it can read our message
  auth         TEXT NOT NULL,
  expires_at   TIMESTAMPTZ NOT NULL,
  last_sent_at TIMESTAMPTZ
);
CREATE INDEX push_match ON push_subscriptions (match_id, expires_at);

-- Values the server makes once and must keep, such as its push keys.
CREATE TABLE server_values (
  name  TEXT PRIMARY KEY,
  value JSONB NOT NULL
);

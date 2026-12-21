-- Users who can log in. Every account is a 'fan' unless created as 'admin'
-- by the server itself (see src/auth/seedAdmin.js).
CREATE TABLE users (
  id            SERIAL PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,          -- stored lowercased
  password_hash TEXT NOT NULL,                 -- bcrypt hash, never the password
  name          TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'fan'
                CHECK (role IN ('fan', 'admin')),  -- the database itself rejects any other role
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

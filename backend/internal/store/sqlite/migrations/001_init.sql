-- Plan §2.4. Timestamps are stored as fixed-width RFC 3339 UTC text with
-- milliseconds (2026-12-10T09:16:41.877Z), so text order = time order.

CREATE TABLE sessions (
  id              TEXT PRIMARY KEY,          -- client UUID (idempotency key)
  username        TEXT NOT NULL,
  set_id          TEXT NOT NULL,             -- = set date
  set_version     TEXT NOT NULL,
  distance        INTEGER NOT NULL,          -- computed by the server at insert time
  started_at      TIMESTAMP NOT NULL,
  finished_at     TIMESTAMP NOT NULL,
  received_at     TIMESTAMP NOT NULL,
  device          TEXT NOT NULL,             -- short hash of the device key that submitted it
  hidden          BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX idx_sessions_leaderboard
  ON sessions (set_id, hidden, distance DESC, finished_at ASC);

CREATE TABLE session_answers (
  session_id      TEXT NOT NULL REFERENCES sessions(id),
  question_id     TEXT NOT NULL,
  position        INTEGER NOT NULL,
  answer_id       TEXT,                      -- NULL = timed out
  tier            TEXT,                      -- NULL = timed out or unknown answer
  meters          INTEGER NOT NULL,
  wrong_guesses   INTEGER NOT NULL,
  time_ms         INTEGER NOT NULL,
  PRIMARY KEY (session_id, question_id)
);

-- Personal data kept in its own table: easy to export, easy to delete.
CREATE TABLE contacts (
  session_id      TEXT PRIMARY KEY REFERENCES sessions(id),
  email           TEXT NOT NULL,
  created_at      TIMESTAMP NOT NULL,
  updated_at      TIMESTAMP NOT NULL
);

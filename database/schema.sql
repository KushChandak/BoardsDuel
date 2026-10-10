CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  grade         TEXT NOT NULL,
  xp            INTEGER NOT NULL DEFAULT 0,
);

CREATE TABLE IF NOT EXISTS lobbies (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  code       TEXT NOT NULL UNIQUE,
  host_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  guest_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  status     TEXT NOT NULL DEFAULT 'waiting'
             CHECK (status IN ('waiting', 'playing', 'finished')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
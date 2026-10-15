CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  grade         TEXT NOT NULL,
  xp            INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS lobbies (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  code          TEXT NOT NULL UNIQUE,
  host_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  guest_id      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  subject       TEXT NOT NULL
                CHECK (subject IN ('math', 'physics', 'chemistry')),
  num_questions INTEGER NOT NULL 
                CHECK (num_questions BETWEEN 1 AND 10),
  status        TEXT NOT NULL DEFAULT 'waiting'
                CHECK (status IN ('waiting', 'playing', 'finished')),
  is_public INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
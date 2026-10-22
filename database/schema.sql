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
  subject       TEXT NOT NULL DEFAULT 'math'
                CHECK (subject IN ('math', 'physics', 'chemistry')),
  num_questions INTEGER NOT NULL DEFAULT 1
                CHECK (num_questions BETWEEN 1 AND 10),
  status        TEXT NOT NULL DEFAULT 'waiting'
                CHECK (status IN ('waiting', 'playing', 'finished')),
  is_public INTEGER NOT NULL DEFAULT 0,
  q1_id         INTEGER REFERENCES questions(id),
  q2_id         INTEGER REFERENCES questions(id),
  q3_id         INTEGER REFERENCES questions(id),
  w1_id         INTEGER REFERENCES users(id),
  w2_id         INTEGER REFERENCES users(id),
  w3_id         INTEGER REFERENCES users(id),
  created_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS questions (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  chapter        TEXT NOT NULL,
  subject        TEXT NOT NULL
                 CHECK (subject IN ('math', 'physics', 'chemistry')),
  image_path     TEXT NOT NULL UNIQUE,
  correct_option TEXT NOT NULL
                 CHECK (correct_option IN ('a', 'b', 'c', 'd'))
);
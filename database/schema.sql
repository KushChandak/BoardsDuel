CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  grade         TEXT NOT NULL,
  xp            INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS questions (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  chapter        TEXT NOT NULL,
  subject        TEXT NOT NULL
                 CHECK (subject IN ('math', 'physics', 'chemistry')),
  image_path     TEXT NOT NULL UNIQUE,
  correct_option TEXT NOT NULL
                 CHECK (correct_option IN ('a', 'b', 'c', 'd')),
  grade          INTEGER                      -- 11 or 12 (set by putq.py from questions.csv)
                 CHECK (grade IN (11, 12))
);

-- One row per duel. Players are stored by username (as before).
CREATE TABLE IF NOT EXISTS lobbies (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  code          TEXT NOT NULL UNIQUE,
  host_id       TEXT NOT NULL REFERENCES users(username) ON DELETE CASCADE,
  guest_id      TEXT REFERENCES users(username) ON DELETE SET NULL,
  subject       TEXT NOT NULL DEFAULT 'math'
                CHECK (subject IN ('math', 'physics', 'chemistry')),
  num_questions INTEGER NOT NULL DEFAULT 1
                CHECK (num_questions BETWEEN 1 AND 3),
  syllabus      TEXT NOT NULL DEFAULT 'JE'    -- '11', '12' or 'JE' (full JEE syllabus)
                CHECK (syllabus IN ('11', '12', 'JE')),
  is_public     INTEGER NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'waiting'
                CHECK (status IN ('waiting', 'playing', 'finished')),

  -- the questions picked for this duel (same for both players)
  q1_id         INTEGER REFERENCES questions(id),
  q2_id         INTEGER REFERENCES questions(id),
  q3_id         INTEGER REFERENCES questions(id),

  -- who won the point for each question (NULL = nobody yet)
  w1_id         TEXT REFERENCES users(username) ON DELETE SET NULL,
  w2_id         TEXT REFERENCES users(username) ON DELETE SET NULL,
  w3_id         TEXT REFERENCES users(username) ON DELETE SET NULL,

  -- game clock (all times are the server's time.time())
  cur_q         INTEGER NOT NULL DEFAULT 1,   -- question currently being played
  q_started     REAL,                         -- when cur_q is/was shown
  q_ended       REAL,                         -- when cur_q was decided (NULL = still open)

  -- "is the player still here?" heartbeats
  host_seen     REAL,
  guest_seen    REAL,

  -- final result
  winner        TEXT REFERENCES users(username) ON DELETE SET NULL,  -- NULL = draw
  finish_reason TEXT,                                                -- 'completed' or 'forfeit'

  created_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Every answer a player submits. UNIQUE = one attempt per player per question.
CREATE TABLE IF NOT EXISTS answers (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  lobby_id    INTEGER NOT NULL REFERENCES lobbies(id) ON DELETE CASCADE,
  q_no        INTEGER NOT NULL CHECK (q_no BETWEEN 1 AND 3),
  username    TEXT NOT NULL REFERENCES users(username) ON DELETE CASCADE,
  choice      TEXT NOT NULL CHECK (choice IN ('a', 'b', 'c', 'd')),
  is_correct  INTEGER NOT NULL,
  answered_at REAL NOT NULL,
  UNIQUE (lobby_id, q_no, username)
);

CREATE INDEX IF NOT EXISTS idx_questions_subject ON questions(subject);
CREATE INDEX IF NOT EXISTS idx_questions_subject_grade ON questions(subject, grade);
-- the matching index now includes syllabus, so replace the old one
DROP INDEX IF EXISTS idx_lobbies_matching;
CREATE INDEX IF NOT EXISTS idx_lobbies_matching2
  ON lobbies(is_public, status, subject, num_questions, syllabus);

-- Permanent record of every finished duel (lobbies get cleaned up after a day).
-- Used for XP, the profile history and the stats. Names are stored as text copies.
CREATE TABLE IF NOT EXISTS duels (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  lobby_id      INTEGER NOT NULL UNIQUE,      -- UNIQUE = a duel can only be recorded once
  host          TEXT NOT NULL,
  guest         TEXT NOT NULL,
  subject       TEXT NOT NULL,
  num_questions INTEGER NOT NULL,
  syllabus      TEXT NOT NULL DEFAULT 'JE'    -- '11', '12' or 'JE'
                CHECK (syllabus IN ('11', '12', 'JE')),
  host_score    INTEGER NOT NULL,
  guest_score   INTEGER NOT NULL,
  host_correct  INTEGER NOT NULL,             -- questions each player answered correctly
  guest_correct INTEGER NOT NULL,
  winner        TEXT,                         -- NULL = draw
  reason        TEXT NOT NULL,                -- 'completed' or 'forfeit'
  host_xp       INTEGER NOT NULL,             -- XP each player got from this duel
  guest_xp      INTEGER NOT NULL,
  finished_at   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_duels_host   ON duels(host);
CREATE INDEX IF NOT EXISTS idx_duels_guest  ON duels(guest);
CREATE INDEX IF NOT EXISTS idx_duels_winner ON duels(winner);
CREATE INDEX IF NOT EXISTS idx_users_xp     ON users(xp);
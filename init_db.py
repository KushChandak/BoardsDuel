import os
import sqlite3
import sys

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
conn = sqlite3.connect(os.path.join(BASE_DIR, "duel.db"))
conn.execute("PRAGMA foreign_keys = ON")

# Use this ONCE after updating schema.sql: it throws away old test lobbies and
# answers. Users and questions are NOT touched.
#     python init_db.py --reset-games
if "--reset-games" in sys.argv:
    conn.executescript("DROP TABLE IF EXISTS answers; DROP TABLE IF EXISTS lobbies;")
    print("Old lobbies and answers deleted")

def add_column_if_missing(table, column, definition):
    """CREATE TABLE IF NOT EXISTS never changes a table that already exists, so
    add new columns to old databases here. Does nothing on a fresh database
    (the table doesn't exist yet) or when the column is already there."""
    cols = [r[1] for r in conn.execute(f"PRAGMA table_info({table})")]
    if cols and column not in cols:
        conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")
        print(f"Added {table}.{column}")


# Must run BEFORE schema.sql (its new indexes use these columns).
# Old duels / lobbies count as full-syllabus ('JE'), which is what they were.
add_column_if_missing("questions", "grade", "INTEGER CHECK (grade IN (11, 12))")
add_column_if_missing("lobbies", "syllabus", "TEXT NOT NULL DEFAULT 'JE' CHECK (syllabus IN ('11', '12', 'JE'))")
add_column_if_missing("duels", "syllabus", "TEXT NOT NULL DEFAULT 'JE' CHECK (syllabus IN ('11', '12', 'JE'))")
conn.commit()

with open(os.path.join(BASE_DIR, "database", "schema.sql"), encoding="utf-8") as f:
    conn.executescript(f.read())

conn.commit()
# WAL lets the polling requests read while another request writes
print("journal mode:", conn.execute("PRAGMA journal_mode=WAL").fetchone()[0])
conn.close()
print("Database ready")
"""Make the questions table match the CSVs in questions/.

    python replace_questions.py            preview only, changes nothing
    python replace_questions.py --apply    back up the database, then replace

Keep this next to import_questions.py (it reuses its SUBJECTS list and checks).

A question with the same subject, chapter and text keeps its id, so bookmarks,
reports and history for it survive (its options, answer, difficulty and
explanation are updated). New questions are added. Questions no longer in the
CSVs are deleted, together with the rows that point at them. Users, XP, duel
records and ratings stay.
"""

import sqlite3
import sys
import time

from import_questions import DB_PATH, SUBJECTS, load_subject

# load_subject returns tuples of:
# (subject, chapter, question_text, option_a, option_b, option_c, option_d,
#  correct_option, difficulty, explanation)
questions, errors = {}, []
total_rows = 0
for name, chapters in SUBJECTS:
    rows, errs = load_subject(name, chapters)
    errors += errs
    total_rows += len(rows)
    for q in rows:
        questions[q[:3]] = q          # key = (subject, chapter, text)

if errors:
    print("\n".join(errors[:40]))
    raise SystemExit(f"\n{len(errors)} bad row(s). Nothing changed.")

apply = "--apply" in sys.argv
conn = sqlite3.connect(DB_PATH)
conn.execute("PRAGMA foreign_keys = ON")

if apply:
    backup_path = f"{DB_PATH}.backup-{time.strftime('%Y%m%d-%H%M%S')}"
    backup = sqlite3.connect(backup_path)
    conn.backup(backup)               # safe with WAL mode, unlike a plain file copy
    backup.close()
    print("Backup:", backup_path)

conn.execute("BEGIN IMMEDIATE")
old = {(s, c, t): i for i, s, c, t in
       conn.execute("SELECT id, subject, chapter, question_text FROM questions")}
stale = [i for key, i in old.items() if key not in questions]
new = [q for key, q in questions.items() if key not in old]
kept = [(q, old[key]) for key, q in questions.items() if key in old]

print(f"CSV rows: {total_rows} ({total_rows - len(questions)} duplicates ignored)")
print(f"keep: {len(kept)} | add: {len(new)} | delete: {len(stale)}")

if not apply:
    conn.rollback()
    raise SystemExit("Preview only. Run again with --apply to make the change.")

for q, qid in kept:
    # q[3:] = option_a, option_b, option_c, option_d, correct_option, difficulty, explanation
    conn.execute("""UPDATE questions SET option_a=?, option_b=?, option_c=?, option_d=?,
                    correct_option=?, difficulty=?, explanation=? WHERE id=?""", q[3:] + (qid,))
conn.executemany("""INSERT INTO questions
    (subject, chapter, question_text, option_a, option_b, option_c, option_d,
     correct_option, difficulty, explanation) VALUES (?,?,?,?,?,?,?,?,?,?)""", new)

conn.execute("CREATE TEMP TABLE stale (id INTEGER PRIMARY KEY)")
conn.executemany("INSERT INTO stale VALUES (?)", [(i,) for i in stale])

# Rows without ON DELETE CASCADE have to go first. Notebook entries and
# question reports are removed automatically with their question.
slots = " OR ".join(f"q{n}_id IN (SELECT id FROM stale)" for n in range(1, 12))
conn.execute(f"DELETE FROM lobbies WHERE {slots}")
conn.execute("""DELETE FROM practice_sessions WHERE id IN
    (SELECT session_id FROM practice_answers WHERE question_id IN (SELECT id FROM stale))""")
conn.execute("""DELETE FROM daily_attempts WHERE day IN
    (SELECT day FROM daily_challenges WHERE question_id IN (SELECT id FROM stale))""")
conn.execute("DELETE FROM daily_challenges WHERE question_id IN (SELECT id FROM stale)")
conn.execute("DELETE FROM questions WHERE id IN (SELECT id FROM stale)")
conn.commit()

for name, _ in SUBJECTS:
    n = conn.execute("SELECT COUNT(*) FROM questions WHERE subject=?", (name,)).fetchone()[0]
    print(f"  {name:10s} {n}")
conn.close()
print("Done")
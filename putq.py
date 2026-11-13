import csv, sqlite3

conn = sqlite3.connect("duel.db")

# add the column once; skip if it already exists
cols = [c[1] for c in conn.execute("PRAGMA table_info(questions)")]
if "grade" not in cols:
    conn.execute("ALTER TABLE questions ADD COLUMN grade INTEGER")

with open("questions.csv", newline="", encoding="utf-8-sig") as f:
    rows = list(csv.DictReader(f))

before = conn.execute("SELECT COUNT(*) FROM questions").fetchone()[0]

# new questions
conn.executemany(
    "INSERT OR IGNORE INTO questions (subject, chapter, image_path, correct_option, grade) VALUES (?, ?, ?, ?, ?)",
    [(r["subject"], r["chapter"], r["image_path"], r["correct_option"], int(r["grade"])) for r in rows],
)

# questions already in the DB: INSERT OR IGNORE skipped them, so set grade here
conn.executemany(
    "UPDATE questions SET grade = ? WHERE image_path = ?",
    [(int(r["grade"]), r["image_path"]) for r in rows],
)
conn.commit()

after = conn.execute("SELECT COUNT(*) FROM questions").fetchone()[0]
missing = conn.execute("SELECT COUNT(*) FROM questions WHERE grade IS NULL").fetchone()[0]
print(f"CSV rows: {len(rows)} | added: {after - before} | rows with no grade: {missing}")
conn.close()
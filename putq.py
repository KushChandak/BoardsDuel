import csv, sqlite3

conn = sqlite3.connect("duel.db")
with open("questions.csv", newline="", encoding="utf-8-sig") as f:
    rows = [(r["subject"], r["chapter"], r["image_path"], r["correct_option"])
            for r in csv.DictReader(f)]

before = conn.execute("SELECT COUNT(*) FROM questions").fetchone()[0]
conn.executemany(
    "INSERT OR IGNORE INTO questions (subject, chapter, image_path, correct_option) VALUES (?, ?, ?, ?)",
    rows,
)
conn.commit()
after = conn.execute("SELECT COUNT(*) FROM questions").fetchone()[0]
print(f"CSV rows: {len(rows)} | added: {after - before} | already there or rejected: {len(rows) - (after - before)}")
conn.close()
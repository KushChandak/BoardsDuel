"""Import the six Class 10 question CSVs into the questions table.

    python import_questions.py            (uses DUEL_DB, default boards.db)

Each file in questions/ is a sequence of fixed-size blocks: one block per chapter,
in the order listed in SUBJECTS below. The CSVs are NOT all in textbook order
(maths puts Some Applications of Trigonometry before Circles and Introduction to
Trigonometry last), and two of them do not cover every chapter of the book, so the
mapping is written out here instead of being computed from the row count.

CSV columns: Question_No, Question, Option_A..D, Correct_Option, Difficulty.
Correct_Option holds the text of the right answer (not a letter), so it is matched
against the four options here. LaTeX is kept as-is ($...$); the browser renders it.

Re-running is safe: UNIQUE (subject, chapter, question_text) makes every row an
INSERT OR IGNORE, so existing questions are never duplicated.
"""

import csv
import os
import sqlite3
import sys
import unicodedata

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, os.environ.get("DUEL_DB", "boards.db"))
QUESTIONS_DIR = os.path.join(BASE_DIR, "questions")

HEADER = ["Question_No", "Question", "Option_A", "Option_B", "Option_C", "Option_D",
          "Correct_Option", "Difficulty"]

# subject -> (rows per chapter block, chapter names in CSV block order)
# Class 10, CBSE 2026-27 (rationalised NCERT). History and Economics cover only the
# chapters the CSVs contain; the missing ones have no questions yet.
SUBJECTS = [
    ("science", 30, [
        "Chemical Reactions and Equations",
        "Acids, Bases and Salts",
        "Metals and Non-metals",
        "Carbon and its Compounds",
        "Life Processes",
        "Control and Coordination",
        "How do Organisms Reproduce?",
        "Heredity",
        "Light – Reflection and Refraction",
        "The Human Eye and the Colourful World",
        "Electricity",
        "Magnetic Effects of Electric Current",
        "Our Environment",
    ]),
    ("maths", 50, [
        "Real Numbers",
        "Polynomials",
        "Pair of Linear Equations in Two Variables",
        "Quadratic Equations",
        "Arithmetic Progressions",
        "Triangles",
        "Coordinate Geometry",
        "Some Applications of Trigonometry",
        "Circles",
        "Areas Related to Circles",
        "Surface Areas and Volumes",
        "Statistics",
        "Probability",
        "Introduction to Trigonometry",
    ]),
    ("geography", 30, [
        "Resources and Development",
        "Forest and Wildlife Resources",
        "Water Resources",
        "Agriculture",
        "Minerals and Energy Resources",
        "Manufacturing Industries",
        # Lifelines of National Economy: no questions in the CSV yet
    ]),
    ("civics", 50, [
        "Power Sharing",
        "Federalism",
        "Gender, Religion and Caste",
        "Political Parties",
        "Outcomes of Democracy",
    ]),
    ("history", 30, [
        "The Rise of Nationalism in Europe",
        "Nationalism in India",
        "The Making of a Global World",
        "Print Culture and the Modern World",
        # The Age of Industrialisation: no questions in the CSV yet
    ]),
    ("economics", 50, [
        "Development",
        "Sectors of the Indian Economy",
        "Money and Credit",
        "Globalisation and the Indian Economy",
        # Consumer Rights: no questions in the CSV yet
    ]),
]

DIFFICULTIES = {"Easy", "Medium", "Hard"}


def norm(text):
    """Whitespace-normalised text, so two options that differ only in spacing compare equal."""
    return " ".join(unicodedata.normalize("NFKC", text or "").split())


def read_rows(path):
    """All data rows of one CSV, whether or not it has the header line.
    economics.csv has no header; the other five do."""
    with open(path, encoding="utf-8-sig", newline="") as f:
        rows = list(csv.reader(f))
    if not rows:
        return []
    if [c.strip() for c in rows[0]] == HEADER:
        return rows[1:]
    return rows


def load_subject(name, block_size, chapters):
    """Return (question tuples, errors, blocks) for one subject."""
    path = os.path.join(QUESTIONS_DIR, name + ".csv")
    rows = read_rows(path)
    if len(rows) != block_size * len(chapters):
        raise SystemExit(
            f"{name}: {len(rows)} rows but {len(chapters)} chapters x {block_size} rows "
            f"= {block_size * len(chapters)}. Fix the block size or the chapter list "
            f"in import_questions.py before importing.")
    questions, errors, blocks = [], [], []
    for i, row in enumerate(rows):
        line = i + 2                       # 1-based, plus the header where there is one
        if len(row) != len(HEADER):
            errors.append(f"{name}.csv line {line}: {len(row)} columns, expected 8")
            continue
        no, text, a, b, c, d, correct, difficulty = [x.strip() for x in row]
        opts = {"a": a, "b": b, "c": c, "d": d}
        if not text or not a or not b or not c:
            errors.append(f"{name}.csv line {line}: empty question or option A/B/C")
            continue
        hits = [k for k, v in opts.items() if norm(v) and norm(v) == norm(correct)]
        if len(hits) != 1:
            errors.append(f"{name}.csv line {line}: Correct_Option matches {len(hits)} "
                          f"options ({correct[:60]!r})")
            continue
        if difficulty and difficulty not in DIFFICULTIES:
            errors.append(f"{name}.csv line {line}: unknown difficulty {difficulty!r}")
            continue
        chapter = chapters[i // block_size]
        if i % block_size == 0:
            blocks.append({"subject": name, "chapter": chapter, "count": 0,
                           "first_row": i + 1, "first_question": text})
        blocks[-1]["count"] += 1
        questions.append((name, chapter, text, a, b, c, d or None, hits[0],
                          difficulty or None, int(no) if no.isdigit() else None))
    return questions, errors, blocks


def main():
    if not os.path.isdir(QUESTIONS_DIR):
        raise SystemExit(f"No questions folder at {QUESTIONS_DIR}")

    all_questions, all_errors, all_blocks = [], [], []
    for name, block_size, chapters in SUBJECTS:
        path = os.path.join(QUESTIONS_DIR, name + ".csv")
        if not os.path.isfile(path):
            raise SystemExit(f"Missing {path}")
        questions, errors, blocks = load_subject(name, block_size, chapters)
        all_questions.extend(questions)
        all_errors.extend(errors)
        all_blocks.extend(blocks)

    if all_errors:
        print(f"{len(all_errors)} row(s) cannot be imported:\n")
        for e in all_errors[:40]:
            print("  " + e)
        if len(all_errors) > 40:
            print(f"  ... and {len(all_errors) - 40} more")
        raise SystemExit("\nNothing was imported. Fix the CSV rows above and run again.")

    conn = sqlite3.connect(DB_PATH)
    conn.execute("PRAGMA foreign_keys = ON")
    before = conn.execute("SELECT COUNT(*) FROM questions").fetchone()[0]
    added = 0
    for q in all_questions:
        cur = conn.execute(
            """INSERT OR IGNORE INTO questions
                 (subject, chapter, question_text, option_a, option_b, option_c, option_d,
                  correct_option, difficulty, source_no)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""", q)
        added += cur.rowcount
    conn.commit()
    after = conn.execute("SELECT COUNT(*) FROM questions").fetchone()[0]

    with open(os.path.join(BASE_DIR, "blocks_preview.txt"), "w", encoding="utf-8") as f:
        f.write("Chapter blocks (one per block of the CSV; check these before importing)\n\n")
        for b in all_blocks:
            f.write(f"{b['subject']:10s} rows {b['first_row']:4d}-{b['first_row'] + b['count'] - 1:4d}  "
                    f"{b['chapter']}\n")
            f.write(f"{'':17s}{b['first_question'][:110]}\n")

    print(f"CSV rows: {len(all_questions)} | added: {added} | already present: {len(all_questions) - added}")
    print(f"questions table: {before} -> {after}")
    for name, _block_size, _chapters in SUBJECTS:
        n = conn.execute("SELECT COUNT(*) FROM questions WHERE subject = ?", (name,)).fetchone()[0]
        print(f"  {name:10s} {n}")
    print("\nChapter blocks written to blocks_preview.txt")
    conn.close()


if __name__ == "__main__":
    main()

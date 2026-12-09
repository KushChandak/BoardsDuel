"""Import the six Class 10 question CSVs into the questions table.

    python import_questions.py            (uses DUEL_DB, default boards.db)

One file per subject in questions/ (science.csv, maths.csv, ...), each with a
header line naming these columns:
    Subject, Chapter, Question, Option_A..D, Correct_Option, Difficulty, Explanation
Correct_Option is a letter (A, B, C or D). Chapters can have any number of rows,
in any order. The subject is taken from the file name.

LaTeX is kept as-is ($...$); the browser renders it. Re-running only adds new
rows. To make the table match the CSVs, use replace_questions.py.
"""

import csv
import os
import re
import sqlite3
import sys

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, os.environ.get("DUEL_DB", "boards.db"))
QUESTIONS_DIR = os.path.join(BASE_DIR, "questions")

COLUMNS = ["chapter", "question", "option_a", "option_b", "option_c", "option_d",
           "correct_option", "difficulty", "explanation"]

# subject -> chapter names (Class 10, CBSE 2026-27). The CSV Chapter column must use these.
SUBJECTS = [
    ("science", [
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
    ("maths", [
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
    ("geography", [
        "Resources and Development",
        "Forest and Wildlife Resources",
        "Water Resources",
        "Agriculture",
        "Minerals and Energy Resources",
        "Manufacturing Industries",
        "Lifelines of National Economy",
    ]),
    ("civics", [
        "Power Sharing",
        "Federalism",
        "Gender, Religion and Caste",
        "Political Parties",
        "Outcomes of Democracy",
    ]),
    ("history", [
        "The Rise of Nationalism in Europe",
        "Nationalism in India",
        "The Making of a Global World",
        "Print Culture and the Modern World",
        "The Age of Industrialisation",
    ]),
    ("economics", [
        "Development",
        "Sectors of the Indian Economy",
        "Money and Credit",
        "Globalisation and the Indian Economy",
        "Consumer Rights",
    ]),
]

DIFFICULTIES = {"Easy", "Medium", "Hard"}


def chapter_key(text):
    """So that "01_Real_Numbers", "Light - Reflection & Refraction" and
    "Light – Reflection and Refraction" all match their chapter names."""
    text = re.sub(r"^\s*\d+[\s_.\-]*", "", text)      # drop a leading "01_" / "1." number
    return re.sub(r"[^a-z0-9]", "", text.lower().replace("&", "and"))


def load_subject(name, chapters):
    """Return (question tuples, errors) for one subject."""
    path = os.path.join(QUESTIONS_DIR, name + ".csv")
    try:
        with open(path, encoding="utf-8-sig", newline="") as f:
            rows = list(csv.reader(f))
    except UnicodeDecodeError:
        raise SystemExit(f"{name}.csv is not UTF-8. In Excel: Save As > CSV UTF-8.")
    head = [h.strip().lower() for h in rows[0]] if rows else []
    missing = [c for c in COLUMNS if c not in head]
    if missing:
        raise SystemExit(f"{name}.csv: header is missing {missing}")

    known = {chapter_key(c): c for c in chapters}
    questions, errors = [], []
    for line, row in enumerate(rows[1:], start=2):
        if not any(c.strip() for c in row):
            continue
        r = {h: (row[i].strip() if i < len(row) else "") for i, h in enumerate(head)}
        chapter = known.get(chapter_key(r["chapter"]))
        correct = r["correct_option"].strip().lower()
        if correct not in ("a", "b", "c", "d"):
            # answer given as text: find the one option that equals it
            hits = [l for l in "abcd" if r["option_" + l].strip().lower() == correct]
            if len(hits) == 1:
                correct = hits[0]
        difficulty = r["difficulty"].capitalize()
        if difficulty == "High":
            difficulty = "Hard"
        problem = None
        if chapter is None:
            problem = f"unknown chapter {r['chapter']!r}"
        elif not (r["question"] and r["option_a"] and r["option_b"] and r["option_c"]):
            problem = "empty question or option A/B/C"
        elif correct not in ("a", "b", "c", "d") or not r["option_" + correct]:
            problem = f"Correct_Option {r['correct_option']!r} is not a filled option letter"
        elif difficulty and difficulty not in DIFFICULTIES:
            problem = f"unknown difficulty {difficulty!r}"
        if problem:
            errors.append(f"{name}.csv line {line}: {problem}")
            continue
        questions.append((name, chapter, r["question"], r["option_a"], r["option_b"],
                          r["option_c"], r["option_d"] or None, correct,
                          difficulty or None, r["explanation"] or None))
    return questions, errors


def main():
    if not os.path.isdir(QUESTIONS_DIR):
        raise SystemExit(f"No questions folder at {QUESTIONS_DIR}")

    all_questions, all_errors = [], []
    for name, chapters in SUBJECTS:
        path = os.path.join(QUESTIONS_DIR, name + ".csv")
        if not os.path.isfile(path):
            raise SystemExit(f"Missing {path}")
        questions, errors = load_subject(name, chapters)
        all_questions.extend(questions)
        all_errors.extend(errors)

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
                  correct_option, difficulty, explanation)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""", q)
        added += cur.rowcount
    conn.commit()
    after = conn.execute("SELECT COUNT(*) FROM questions").fetchone()[0]

    print(f"CSV rows: {len(all_questions)} | added: {added} | already present: {len(all_questions) - added}")
    print(f"questions table: {before} -> {after}")
    for name, _chapters in SUBJECTS:
        n = conn.execute("SELECT COUNT(*) FROM questions WHERE subject = ?", (name,)).fetchone()[0]
        print(f"  {name:10s} {n}")
    conn.close()


if __name__ == "__main__":
    main()
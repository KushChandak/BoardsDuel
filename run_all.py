import importlib.util, os, re, subprocess, sys, tempfile, unicodedata
from pathlib import Path

HERE = Path(__file__).resolve().parent
EXTRACT_SCRIPT = HERE / "extractq.py"
PDF_FOLDER = HERE / "pdfs"          # folder holding the PDFs (subfolders are searched too)
DEFAULT_SUBJECT = "physics"       # used when a PDF is not inside a math/physics/chemistry folder
DRY_RUN = False                     # True = only show the plan. Set to False to really run.
SKIP_DONE = True                    # skip chapters that already have a questions_<chapter>.csv
REMOVE = ["Previous Year Questions with Answer Key", "JEE", "Main"]   # words stripped from chapter names
SUBJECTS = {"math", "physics", "chemistry"}
LOG_DIR = HERE / "logs"

def chapter_from_name(stem):
    for phrase in REMOVE:
        pattern = r"(?<![A-Za-z0-9])" + r"[\s_\-]+".join(map(re.escape, phrase.split())) + r"(?![A-Za-z0-9])"
        stem = re.sub(pattern, " ", stem, flags=re.IGNORECASE)
    stem = unicodedata.normalize("NFKD", stem).encode("ascii", "ignore").decode()
    return re.sub(r"[^A-Za-z0-9]+", "_", stem).strip("_").lower()

def subject_for(pdf):
    parent = pdf.parent.name.lower()
    return parent if parent in SUBJECTS else DEFAULT_SUBJECT

def run_one(item, source):
    code = source
    for name, value in (("PDF", str(item["pdf"])), ("SUBJECT", item["subject"]), ("CHAPTER", item["chapter"])):
        code, n = re.subn(rf"^{name}\s*=.*$", lambda m: f"{name} = {value!r}", code, flags=re.MULTILINE)
        if n != 1:
            return "FAILED", f"extractq.py needs exactly one '{name} = ...' line at the top (found {n})"
    tmp = tempfile.NamedTemporaryFile("w", suffix=".py", delete=False, encoding="utf-8", dir=HERE)
    tmp.write(code)
    tmp.close()
    try:
        proc = subprocess.run([sys.executable, tmp.name], cwd=HERE, capture_output=True, text=True,
                              encoding="utf-8", errors="replace",
                              env={**os.environ, "PYTHONIOENCODING": "utf-8"})
    finally:
        os.unlink(tmp.name)
    out = (proc.stdout or "") + "\n" + (proc.stderr or "")
    LOG_DIR.mkdir(exist_ok=True)
    (LOG_DIR / f"{item['chapter']}.log").write_text(out, encoding="utf-8")
    lines = [l for l in out.splitlines() if l.strip()]
    if proc.returncode != 0:
        return "FAILED", (lines[-1] if lines else "script crashed")
    if not (HERE / f"questions_{item['chapter']}.csv").exists():
        return "FAILED", "no CSV was created"
    m = re.search(r"MCQs found: (\d+) \| in CSV: (\d+)", out)
    if not m:
        return "CHECK", "could not read the result line, open the log"
    found, in_csv = int(m.group(1)), int(m.group(2))
    if in_csv == 0:
        return "CHECK", f"{found} questions found but 0 in the CSV (answer key not read?)"
    if in_csv < found:
        return "CHECK", f"{found - in_csv} of {found} questions have no answer and were left out"
    return "OK", f"{in_csv} questions"

def main():
    problems = []
    if not EXTRACT_SCRIPT.exists():
        problems.append(f"extractq.py not found at {EXTRACT_SCRIPT}")
    if not PDF_FOLDER.is_dir():
        problems.append(f"PDF folder not found: {PDF_FOLDER} (change PDF_FOLDER at the top)")
    for mod, pkg in (("pymupdf", "pymupdf"), ("PIL", "pillow")):
        if importlib.util.find_spec(mod) is None:
            problems.append(f"missing package, run: pip install {pkg}")
    if problems:
        sys.exit("Fix this first:\n  " + "\n  ".join(problems))

    pdfs = sorted(p for p in PDF_FOLDER.rglob("*") if p.suffix.lower() == ".pdf")
    if not pdfs:
        sys.exit(f"No PDFs found in {PDF_FOLDER}")

    plan, seen = [], {}
    for p in pdfs:
        ch = chapter_from_name(p.stem)
        item = dict(pdf=p, subject=subject_for(p), chapter=ch, skip="")
        if not ch:
            item["skip"] = "chapter name would be empty"
        elif ch in seen:
            item["skip"] = f"same chapter name as '{seen[ch]}', rename one of the PDFs"
        elif SKIP_DONE and (HERE / f"questions_{ch}.csv").exists():
            item["skip"] = "already done (questions_%s.csv exists)" % ch
        if ch and ch not in seen:
            seen[ch] = p.name
        plan.append(item)

    print(f"Found {len(plan)} PDFs:\n")
    for it in plan:
        tag = f"  -> SKIP: {it['skip']}" if it["skip"] else ""
        print(f"  {it['pdf'].name}\n      subject={it['subject']}  chapter={it['chapter']}{tag}")
    if DRY_RUN:
        print("\nDry run only, nothing was processed. Set DRY_RUN = False to run.")
        return

    source = EXTRACT_SCRIPT.read_text(encoding="utf-8")
    results = []
    todo = [it for it in plan if not it["skip"]]
    for i, it in enumerate(todo, 1):
        print(f"\n[{i}/{len(todo)}] {it['chapter']} ...", flush=True)
        status, note = run_one(it, source)
        print(f"    {status}: {note}")
        results.append((it["chapter"], status, note))

    print("\n===== SUMMARY =====")
    for ch, status, note in results:
        print(f"{status:7} {ch}: {note}")
    for it in plan:
        if it["skip"]:
            print(f"SKIPPED {it['chapter'] or it['pdf'].name}: {it['skip']}")
    bad = [r for r in results if r[1] != "OK"]
    print("\nAll chapters OK." if not bad else
          f"\n{len(bad)} chapter(s) need attention. Open logs/<chapter>.log and key_<chapter>.txt for those.")

main()
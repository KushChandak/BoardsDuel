import csv, os, re
import pymupdf
from PIL import Image, ImageOps

PDF = "Thermodynamics.pdf"                 # the watermark-removed PDF
SUBJECT = "chemistry"
CHAPTER = "thermodynamics"       # used in file names; keeps chapters from colliding
IMG_DIR = "questions"               # stored in the DB as questions/<file>.png
OUT_DIR = os.path.join("static", IMG_DIR)
ORIG_DIR = "originals"              # white-background copies, for checking and for re-colouring later
SAVE_ORIGINALS = True
DPI = 200
TEXT_COLOR = (235, 235, 235)        # colour of the text on the transparent PNG
PAD = 10                            # pixels of space kept around the question after trimming
INCLUDE_HEADER = False              # True keeps the "Q51. JEE Main 2021..." line in the image

os.makedirs(OUT_DIR, exist_ok=True)
if SAVE_ORIGINALS:
    os.makedirs(ORIG_DIR, exist_ok=True)

def trim(img):
    """Crop to the ink, plus a small pad: no extra gaps above or below."""
    bbox = img.convert("L").point(lambda v: 255 if v < 200 else 0).getbbox()
    if not bbox:
        return None
    l, t, r, b = bbox
    return img.crop((max(0, l - PAD), max(0, t - PAD),
                     min(img.width, r + PAD), min(img.height, b + PAD)))

def recolor(img):
    """Dark pixels become opaque text_color, everything else transparent."""
    gray = img.convert("L")
    alpha = ImageOps.invert(gray).point(lambda v: 0 if v < 40 else v)
    out = Image.new("RGBA", gray.size, TEXT_COLOR + (0,))
    out.putalpha(alpha)
    return out

def find_questions(page):
    """Returns (list of MCQ regions on this page, number of non-MCQ skipped)."""
    W, H = page.rect.width, page.rect.height
    sol = page.search_for("Open solution")
    if not sol:
        return [], 0, False
    right = min(r.x0 for r in sol) - 14            # cut off the QR code column
    seps = sorted(d["rect"].y0 for d in page.get_drawings()
                  if d["rect"].width > 0.7 * W and d["rect"].height < 3)   # the red divider lines
    foot = page.search_for("Keep practising")
    page_end = foot[0].y0 - 2 if foot else H
    words = page.get_text("words")
    heads = sorted(((w[1], w) for w in words
                    if re.fullmatch(r"Q\d+\.", w[4]) and w[0] < 0.12 * W), key=lambda t: t[0])
    found, skipped = [], 0
    for i, (_, w) in enumerate(heads):
        qno = int(w[4][1:-1])
        line = [x for x in words if w[1] <= (x[1] + x[3]) / 2 <= w[3]]   # words on the header line
        header_text = " ".join(x[4] for x in sorted(line, key=lambda x: x[0]))
        h_top, h_bot = min(x[1] for x in line), max(x[3] for x in line)
        top = h_top - 2 if INCLUDE_HEADER else h_bot + 1
        limits = [page_end]
        below = [s for s in seps if s > h_bot + 5]
        if below:
            limits.append(below[0] - 1)
        if i + 1 < len(heads):
            limits.append(heads[i + 1][0] - 2)
        rect = pymupdf.Rect(0, top, right, min(limits))
        txt = page.get_text("text", clip=rect)
        if all(re.search(rf"\({L}\)", txt, re.I) for L in "ABCD"):
            m = re.search(r"JEE\s+\w+\s+(\d{4})", header_text)
            found.append(dict(qno=qno, page=page.number, rect=rect, year=m.group(1) if m else ""))
        else:
            skipped += 1                              # numerical question: no options A to D
    return found, skipped, True

def read_key(doc, last_q_page):
    pages = list(range(last_q_page + 1, len(doc)))
    if not pages:
        print("WARNING: no pages after the questions, reading the last 2 pages instead")
        pages = list(range(max(0, len(doc) - 2), len(doc)))
    text = "\n".join(doc[i].get_text() for i in pages)
    with open("key_text.txt", "w", encoding="utf-8") as f:
        f.write(text)                                  # so you can see exactly what it read
    key = {}
    pat = r"(?<!\d)(?:Q\s*)?(\d{1,3})\s*[.):\-\u2013]?\s*\(?\s*([A-Da-d])\s*\)?(?![A-Za-z0-9])"
    for m in re.finditer(pat, text):
        key.setdefault(int(m.group(1)), m.group(2).lower())
    return key

doc = pymupdf.open(PDF)
qs, numeric, last_q_page = [], 0, -1
for page in doc:
    found, skipped, has_q = find_questions(page)
    qs += found
    numeric += skipped
    if has_q:
        last_q_page = page.number

if not qs:
    raise SystemExit("No questions found. This PDF may have lost its text layer (it may be "
                     "pictures only), or the page layout differs. Tell me which.")

key = read_key(doc, last_q_page)
print("answer key entries found:", len(key))

rows, missing = [], []
for q in qs:
    pix = doc[q["page"]].get_pixmap(clip=q["rect"], dpi=DPI)
    img = trim(Image.frombytes("RGB", (pix.width, pix.height), pix.samples))
    if img is None:
        missing.append(q["qno"])
        continue
    name = f"{CHAPTER}_q{q['qno']}.png"
    if SAVE_ORIGINALS:
        img.save(os.path.join(ORIG_DIR, name))
    recolor(img).save(os.path.join(OUT_DIR, name))
    ans = key.get(q["qno"])
    if not ans:
        missing.append(q["qno"])
        continue
    rows.append(dict(subject=SUBJECT, image_path=f"{IMG_DIR}/{name}",
                     correct_option=ans, year=q["year"], chapter=CHAPTER))

with open(f"questions_{CHAPTER}.csv", "w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=["subject", "chapter", "image_path", "correct_option"], extrasaction="ignore")
    w.writeheader()
    w.writerows(rows)

print(f"MCQs found: {len(qs)} | in CSV: {len(rows)} | numerical skipped: {numeric}")
if missing:
    print("images made but NOT in the CSV (no answer found):", missing)
for r in rows[:3]:
    print(r)
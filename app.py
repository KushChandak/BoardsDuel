import os
import random
import re
import sqlite3
import time
from contextlib import contextmanager
from functools import wraps

from flask import (Flask, abort, flash, jsonify, redirect, render_template,
                   request, session, url_for)
from flask_bcrypt import Bcrypt

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "duel.db")

# ---------------------------------------------------------------- settings
COUNTDOWN_SECONDS = 4      # "get ready" before question 1
REVEAL_SECONDS = 4         # pause after a question to show the answer
FORFEIT_SECONDS = 20       # a player who stops responding this long loses
# There is NO time limit per question: first correct answer wins the point.
# True : a wrong answer gives the point to the opponent straight away.
# False: a wrong answer only locks you out; the opponent can still answer
#        (if both answer wrong, nobody gets the point).
WRONG_ANSWER_GIVES_POINT_TO_OPPONENT = True
HOST_FRESH_SECONDS = 15    # only match with hosts that are still on the lobby page
SUBJECTS = ("math", "physics", "chemistry")
MAX_QUESTIONS = 3
# Syllabus of a lobby: "11" = class 11 only, "12" = class 12 only, "JE" = full JEE syllabus.
# These exact strings are what the home-page form must send in a field named "syllabus".
SYLLABI = ("11", "12", "JE")
DEFAULT_SYLLABUS = "JE"    # used only when the form sends no syllabus field at all

# XP, paid out once when a duel finishes
XP_WIN = 30                # for winning the duel
XP_DRAW = 15               # for a draw (both players finished it)
XP_PER_CORRECT = 10        # for EVERY question you answered correctly, even if you lose
USERNAME_RE = re.compile(r"^[A-Za-z0-9_]{3,20}$")


def load_secret_key():
    """Secret key from the SECRET_KEY env var, else from a local .secret_key file."""
    key = os.environ.get("SECRET_KEY")
    if key:
        return key
    path = os.path.join(BASE_DIR, ".secret_key")
    if not os.path.exists(path):
        with open(path, "w") as f:
            f.write(os.urandom(32).hex())
    with open(path) as f:
        return f.read().strip()


app = Flask(__name__)
app.secret_key = load_secret_key()
bcrypt = Bcrypt(app)


@app.before_request
def make_session_permanent():
    session.permanent = True


# ---------------------------------------------------------------- database
@contextmanager
def db():
    """Use as:  with db() as conn: ...
    Commits when the block ends normally, rolls back on an error,
    and ALWAYS closes the connection."""
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def check_schema():
    """Stop with a clear message if the lobbies table is from the old version."""
    with db() as conn:
        cols = [r["name"] for r in conn.execute("PRAGMA table_info(lobbies)")]
        duel_cols = [r["name"] for r in conn.execute("PRAGMA table_info(duels)")]
        q_cols = [r["name"] for r in conn.execute("PRAGMA table_info(questions)")]
        tables = [r["name"] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")]
        no_grade = (conn.execute("SELECT COUNT(*) FROM questions WHERE grade IS NULL").fetchone()[0]
                    if "grade" in q_cols else 0)
    if "cur_q" not in cols:
        raise SystemExit("\nYour lobbies table is out of date.\n"
                         "Stop the app and run:  python init_db.py --reset-games\n")
    if "duels" not in tables:
        raise SystemExit("\nThe duels (history) table is missing.\n"
                         "Stop the app and run:  python init_db.py\n")
    missing = []
    if "grade" not in q_cols:
        missing.append("ALTER TABLE questions ADD COLUMN grade INTEGER;   "
                       "(then run: python putq.py)")
    if "syllabus" not in cols:
        missing.append("ALTER TABLE lobbies ADD COLUMN syllabus TEXT NOT NULL DEFAULT 'JE';")
    if "syllabus" not in duel_cols:
        missing.append("ALTER TABLE duels ADD COLUMN syllabus TEXT NOT NULL DEFAULT 'JE';")
    if missing:
        raise SystemExit("\nThe database is missing the syllabus columns. Stop the app and run:\n  "
                         + "\n  ".join(missing) + "\n")
    if no_grade:
        print(f"WARNING: {no_grade} questions have no grade. They will only appear in "
              "full-syllabus (JE) lobbies. Run: python putq.py")


def login_required(f):
    @wraps(f)
    def wrapper(*args, **kwargs):
        if "username" not in session:
            if request.path.startswith("/api/"):
                return jsonify(error="not logged in"), 401
            return redirect(url_for("login"))
        return f(*args, **kwargs)
    return wrapper


# ---------------------------------------------------------------- accounts
def create_user(username, password, grade):
    password_hash = bcrypt.generate_password_hash(password).decode("utf-8")
    try:
        with db() as conn:
            conn.execute(
                "INSERT INTO users (username, password_hash, grade) VALUES (?, ?, ?)",
                (username, password_hash, grade),
            )
        return True
    except sqlite3.IntegrityError:
        return False


@app.route("/")
def index():
    if "username" in session:
        return redirect(url_for("home"))
    return redirect(url_for("q"))


@app.route("/q")
def q():
    return render_template("question.html")


@app.route("/signup")
def signup():
    return render_template("signup.html")


@app.route("/register", methods=["POST"])
def register():
    username = request.form.get("username", "").strip()
    password = request.form.get("password", "")
    grade = request.form.get("class", "").strip()
    if not username or not password or not grade:
        return render_template("signup.html", error="Fill in every field.")
    if not USERNAME_RE.match(username):
        return render_template("signup.html",
                               error="Username: 3-20 letters, numbers or underscores.")
    if create_user(username, password, grade):
        session["username"] = username
        session["grade"] = grade
        return redirect(url_for("home"))
    return render_template("signup.html", error="That username is taken.")


@app.route("/login")
def login():
    return render_template("login.html")


@app.route("/validatelogin", methods=["POST"])
def validatelogin():
    username = request.form.get("username", "").strip()
    password = request.form.get("password", "")
    with db() as conn:
        user = conn.execute(
            "SELECT password_hash, grade FROM users WHERE username = ?", (username,)
        ).fetchone()
    if user is None or not bcrypt.check_password_hash(user["password_hash"], password):
        return render_template("login.html", error="Wrong username or password.")
    session["username"] = username
    session["grade"] = user["grade"]
    return redirect(url_for("home"))


@app.route("/logout", methods=["POST"])
def logout():
    me = session.get("username")
    if me:
        with db() as conn:
            conn.execute("DELETE FROM lobbies WHERE host_id = ? AND status = 'waiting'", (me,))
    session.clear()
    return redirect(url_for("q"))


@app.route("/home")
@login_required
def home():
    with db() as conn:
        row = conn.execute("SELECT xp FROM users WHERE username = ?",
                           (session["username"],)).fetchone()
        xp = row["xp"] if row else 0
        rank = rank_of(conn, xp)
    return render_template("home.html", username=session["username"], xp=xp, rank=rank)


# ---------------------------------------------------------------- lobby helpers
class NotEnoughQuestions(Exception):
    pass


def make_code():
    return str(random.randint(1, 9999)).zfill(4)


def read_settings():
    """Subject, number of questions and syllabus from the home page form
    (None if invalid). Form fields: "subject", "amount", "syllabus"."""
    subject = request.form.get("subject", "")
    amount = request.form.get("amount", "")
    syllabus = request.form.get("syllabus", DEFAULT_SYLLABUS).strip()
    if subject not in SUBJECTS or not amount.isdigit() or syllabus not in SYLLABI:
        return None
    if not 1 <= int(amount) <= MAX_QUESTIONS:
        return None
    return subject, int(amount), syllabus


def pick_question_ids(conn, subject, amount, syllabus):
    """Random question ids for one lobby, filtered by syllabus:
         "JE"  -> any grade (full JEE syllabus)
         "11"  -> only questions with grade = 11
         "12"  -> only questions with grade = 12"""
    if syllabus == "JE":
        rows = conn.execute(
            "SELECT id FROM questions WHERE subject = ? ORDER BY RANDOM() LIMIT ?",
            (subject, amount)).fetchall()
    else:
        rows = conn.execute(
            "SELECT id FROM questions WHERE subject = ? AND grade = ? ORDER BY RANDOM() LIMIT ?",
            (subject, int(syllabus), amount)).fetchall()
    return [r["id"] for r in rows]


def create_lobby(conn, host, subject, amount, syllabus, public):
    """Insert a waiting lobby with random questions picked now (so both players
    get the same ones). Returns the lobby code."""
    # tidy up: very old lobbies, and my own abandoned waiting lobbies
    conn.execute("DELETE FROM lobbies WHERE created_at < datetime('now', '-1 day')")
    conn.execute("DELETE FROM lobbies WHERE status = 'waiting' "
                 "AND created_at < datetime('now', '-1 hour')")
    conn.execute("DELETE FROM lobbies WHERE host_id = ? AND status = 'waiting'", (host,))

    picked = pick_question_ids(conn, subject, amount, syllabus)
    if len(picked) < amount:
        raise NotEnoughQuestions()
    ids = picked + [None] * (3 - len(picked))

    for _ in range(30):
        code = make_code()
        try:
            conn.execute(
                """INSERT INTO lobbies (code, host_id, is_public, subject, num_questions,
                                        syllabus, q1_id, q2_id, q3_id, host_seen)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (code, host, public, subject, amount, syllabus,
                 ids[0], ids[1], ids[2], time.time()),
            )
            return code
        except sqlite3.IntegrityError as e:
            if "lobbies.code" in str(e):      # code already used: try another
                continue
            raise                             # a real problem (e.g. unknown user)
    raise RuntimeError("could not find a free lobby code")


def claim_lobby(conn, code, me):
    """Take the guest seat. ONE conditional UPDATE, so if two people try at the
    same moment only one of them gets rowcount == 1."""
    now = time.time()
    cur = conn.execute(
        """UPDATE lobbies
           SET guest_id = ?, status = 'playing', cur_q = 1,
               q_started = ?, q_ended = NULL, host_seen = ?, guest_seen = ?
           WHERE code = ? AND guest_id IS NULL AND status = 'waiting' AND host_id != ?""",
        (me, now + COUNTDOWN_SECONDS, now, now, code, me),
    )
    return cur.rowcount == 1


# ---------------------------------------------------------------- lobby routes
@app.route("/find", methods=["POST"])
@login_required
def find():
    settings = read_settings()
    if settings is None:
        flash("Pick a subject, a syllabus and a number of questions.")
        return redirect(url_for("home"))
    subject, amount, syllabus = settings
    me = session["username"]
    try:
        with db() as conn:
            for _ in range(5):
                cand = conn.execute(
                    """SELECT code FROM lobbies
                       WHERE is_public = 1 AND subject = ? AND num_questions = ?
                         AND syllabus = ?
                         AND status = 'waiting' AND guest_id IS NULL
                         AND host_id != ? AND host_seen > ?
                       ORDER BY id LIMIT 1""",
                    (subject, amount, syllabus, me, time.time() - HOST_FRESH_SECONDS),
                ).fetchone()
                if cand is None:
                    break
                if claim_lobby(conn, cand["code"], me):
                    return redirect(url_for("lobby", code=cand["code"]))
                # someone else took it first: look again
            code = create_lobby(conn, me, subject, amount, syllabus, public=1)
            return redirect(url_for("lobby", code=code))
    except NotEnoughQuestions:
        flash(f"Not enough {subject} questions for the {syllabus} syllabus yet.")
        return redirect(url_for("home"))


@app.route("/create", methods=["POST"])
@login_required
def create():
    """Private lobby: share the code with a friend."""
    settings = read_settings()
    if settings is None:
        flash("Pick a subject, a syllabus and a number of questions.")
        return redirect(url_for("home"))
    subject, amount, syllabus = settings
    try:
        with db() as conn:
            code = create_lobby(conn, session["username"], subject, amount, syllabus, public=0)
        return redirect(url_for("lobby", code=code))
    except NotEnoughQuestions:
        flash(f"Not enough {subject} questions for the {syllabus} syllabus yet.")
        return redirect(url_for("home"))


@app.route("/join", methods=["POST"])
@login_required
def join():
    code = request.form.get("code", "").strip()
    if not code.isdigit() or len(code) > 4:
        flash("Lobby codes are 4 digits.")
        return redirect(url_for("home"))
    code = code.zfill(4)
    with db() as conn:
        ok = claim_lobby(conn, code, session["username"])
    if not ok:
        flash("That lobby doesn't exist, is already full, or is your own.")
        return redirect(url_for("home"))
    return redirect(url_for("lobby", code=code))


@app.route("/lobby/<code>/leave", methods=["POST"])
@login_required
def leave(code):
    with db() as conn:
        conn.execute("DELETE FROM lobbies WHERE code = ? AND host_id = ? AND status = 'waiting'",
                     (code, session["username"]))
    return redirect(url_for("home"))


def my_lobby(conn, code):
    """The lobby row, only if the logged-in user is the host or the guest."""
    d = conn.execute("SELECT * FROM lobbies WHERE code = ?", (code,)).fetchone()
    me = session["username"]
    if d is None or me not in (d["host_id"], d["guest_id"]):
        abort(404)
    return d, me


def touch(conn, d, me):
    """Heartbeat: remember that this player is still here."""
    col = "host_seen" if me == d["host_id"] else "guest_seen"
    conn.execute(f"UPDATE lobbies SET {col} = ? WHERE code = ?", (time.time(), d["code"]))


@app.route("/lobby/<code>")
@login_required
def lobby(code):
    with db() as conn:
        d, me = my_lobby(conn, code)
    if d["status"] == "playing":
        return redirect(url_for("duel", code=code))
    if d["status"] == "finished":
        return redirect(url_for("result", code=code))
    return render_template("lobby.html", code=code, public=bool(d["is_public"]),
                           subject=d["subject"], amount=d["num_questions"],
                           syllabus=d["syllabus"], is_host=(me == d["host_id"]))


@app.route("/api/lobby/<code>")
@login_required
def lobby_api(code):
    """Polled by the waiting screen. Read-only apart from the heartbeat."""
    with db() as conn:
        d, me = my_lobby(conn, code)
        touch(conn, d, me)
    return jsonify(status=d["status"])


# ---------------------------------------------------------------- the duel
def scores(d, me):
    mine = sum(1 for i in (1, 2, 3) if d[f"w{i}_id"] == me)
    theirs = sum(1 for i in (1, 2, 3) if d[f"w{i}_id"] not in (None, me))
    return mine, theirs


def on_duel_finished(conn, d, winner, reason):
    """Called exactly once per duel, the moment it finishes (inside the same
    database transaction). Records the duel in the permanent history and pays out XP.

      XP = XP_WIN (winner) or XP_DRAW (draw) + XP_PER_CORRECT for every question
      that player answered correctly, even if they lose the duel.
    """
    host, guest = d["host_id"], d["guest_id"]
    if host is None or guest is None:      # a player's account was deleted mid-duel
        return

    correct = {host: 0, guest: 0}
    for r in conn.execute("SELECT username, COUNT(*) AS n FROM answers "
                          "WHERE lobby_id = ? AND is_correct = 1 GROUP BY username", (d["id"],)):
        correct[r["username"]] = r["n"]
    host_score, guest_score = scores(d, host)

    def xp_for(player):
        if winner == player:
            base = XP_WIN
        elif winner is None and reason == "completed":
            base = XP_DRAW
        else:
            base = 0
        return base + XP_PER_CORRECT * correct[player]

    host_xp, guest_xp = xp_for(host), xp_for(guest)
    # lobby_id is UNIQUE, so even if this ran twice the XP would only be paid once
    cur = conn.execute(
        """INSERT OR IGNORE INTO duels
             (lobby_id, host, guest, subject, num_questions, syllabus, host_score, guest_score,
              host_correct, guest_correct, winner, reason, host_xp, guest_xp)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (d["id"], host, guest, d["subject"], d["num_questions"], d["syllabus"],
         host_score, guest_score,
         correct[host], correct[guest], winner, reason, host_xp, guest_xp))
    if cur.rowcount == 1:
        conn.execute("UPDATE users SET xp = xp + ? WHERE username = ?", (host_xp, host))
        conn.execute("UPDATE users SET xp = xp + ? WHERE username = ?", (guest_xp, guest))


def finish(conn, code, winner, reason):
    cur = conn.execute(
        "UPDATE lobbies SET status = 'finished', winner = ?, finish_reason = ? "
        "WHERE code = ? AND status = 'playing'", (winner, reason, code))
    if cur.rowcount == 1:      # only the request that really finished it runs the hook
        d = conn.execute("SELECT * FROM lobbies WHERE code = ?", (code,)).fetchone()
        on_duel_finished(conn, d, winner, reason)


def advance(conn, code):
    """Moves the duel forward based on the clock. Safe to call from every poll:
    each step is a conditional UPDATE, so it happens only once."""
    for _ in range(8):
        now = time.time()
        d = conn.execute("SELECT * FROM lobbies WHERE code = ?", (code,)).fetchone()
        if d is None or d["status"] != "playing":
            break

        # 1) did someone stop responding?
        host_gone = now - (d["host_seen"] or now) > FORFEIT_SECONDS
        guest_gone = now - (d["guest_seen"] or now) > FORFEIT_SECONDS
        if host_gone or guest_gone:
            winner = d["guest_id"] if host_gone and not guest_gone else \
                     d["host_id"] if guest_gone and not host_gone else None
            finish(conn, code, winner, "forfeit")
            continue

        n, total = d["cur_q"], d["num_questions"]

        # 2) question still open?
        if d["q_ended"] is None:
            if now < d["q_started"]:
                break                                        # still counting down
            decided = d[f"w{n}_id"] is not None
            if not decided:
                answered = conn.execute(
                    "SELECT COUNT(*) FROM answers WHERE lobby_id = ? AND q_no = ?",
                    (d["id"], n)).fetchone()[0]
                decided = answered >= 2          # both tried and both were wrong
            if not decided:
                break
            conn.execute("UPDATE lobbies SET q_ended = ? "
                         "WHERE code = ? AND cur_q = ? AND q_ended IS NULL", (now, code, n))
            continue

        # 3) question decided: wait for the reveal pause, then move on
        if now < d["q_ended"] + REVEAL_SECONDS:
            break
        if n < total:
            conn.execute("UPDATE lobbies SET cur_q = cur_q + 1, q_started = ?, q_ended = NULL "
                         "WHERE code = ? AND cur_q = ? AND q_ended IS NOT NULL",
                         (d["q_ended"] + REVEAL_SECONDS, code, n))
        else:
            host_pts, guest_pts = scores(d, d["host_id"])
            winner = d["host_id"] if host_pts > guest_pts else \
                     d["guest_id"] if guest_pts > host_pts else None
            finish(conn, code, winner, "completed")
    return conn.execute("SELECT * FROM lobbies WHERE code = ?", (code,)).fetchone()


def build_state(conn, d, me):
    """Everything the duel screen needs. Never includes the correct answer
    until the question is over."""
    now = time.time()
    opponent = d["guest_id"] if me == d["host_id"] else d["host_id"]
    my_pts, opp_pts = scores(d, me)
    s = {"me": me, "opponent": opponent, "total": d["num_questions"],
         "question_no": d["cur_q"], "my_score": my_pts, "opp_score": opp_pts}

    if d["status"] != "playing":
        s["phase"] = d["status"]            # 'waiting' or 'finished'
        return s

    n = d["cur_q"]
    if now < d["q_started"]:
        s["phase"] = "countdown"
        s["seconds_to_start"] = d["q_started"] - now
        return s
    if d["q_ended"] is None:
        s["phase"] = "question"
    else:
        s["phase"] = "reveal"
        s["seconds_to_next"] = max(0.0, d["q_ended"] + REVEAL_SECONDS - now)

    q = conn.execute("SELECT image_path, correct_option FROM questions WHERE id = ?",
                     (d[f"q{n}_id"],)).fetchone()
    s["image"] = url_for("static", filename=q["image_path"])
    mine = conn.execute("SELECT choice FROM answers WHERE lobby_id = ? AND q_no = ? AND username = ?",
                        (d["id"], n, me)).fetchone()
    s["my_choice"] = mine["choice"] if mine else None
    if s["phase"] == "reveal":
        s["correct_option"] = q["correct_option"]
        w = d[f"w{n}_id"]
        s["q_winner"] = "me" if w == me else ("opponent" if w else None)
    return s


@app.route("/duel/<code>")
@login_required
def duel(code):
    with db() as conn:
        d, me = my_lobby(conn, code)
    if d["status"] == "waiting":
        return redirect(url_for("lobby", code=code))
    if d["status"] == "finished":
        return redirect(url_for("result", code=code))
    return render_template("duel.html", code=code, me=me)


@app.route("/api/duel/<code>/state")
@login_required
def duel_state(code):
    with db() as conn:
        d, me = my_lobby(conn, code)
        touch(conn, d, me)
        d = advance(conn, code)
        return jsonify(build_state(conn, d, me))


@app.route("/api/duel/<code>/answer", methods=["POST"])
@login_required
def duel_answer(code):
    data = request.get_json(silent=True) or {}
    choice = str(data.get("choice", "")).lower()
    q_no = data.get("q_no")
    if choice not in ("a", "b", "c", "d") or not isinstance(q_no, int) or not 1 <= q_no <= 3:
        return jsonify(error="bad request"), 400

    with db() as conn:
        d, me = my_lobby(conn, code)
        touch(conn, d, me)
        d = advance(conn, code)

        # the answer only counts for the question that is open right now
        if (d["status"] != "playing" or d["cur_q"] != q_no or d["q_ended"] is not None
                or time.time() < d["q_started"]):
            return jsonify(result="closed")

        correct = conn.execute("SELECT correct_option FROM questions WHERE id = ?",
                               (d[f"q{q_no}_id"],)).fetchone()["correct_option"]
        is_correct = int(choice == correct)
        try:
            conn.execute("INSERT INTO answers (lobby_id, q_no, username, choice, is_correct, answered_at) "
                         "VALUES (?, ?, ?, ?, ?, ?)", (d["id"], q_no, me, choice, is_correct, time.time()))
        except sqlite3.IntegrityError:
            return jsonify(result="already")      # one attempt per question

        # "UPDATE ... WHERE w_id IS NULL" means only the first one to get here scores
        # (same trick as taking the guest seat).
        take_point = f"UPDATE lobbies SET w{q_no}_id = ? " \
                     f"WHERE code = ? AND w{q_no}_id IS NULL AND q_ended IS NULL"
        if is_correct:
            cur = conn.execute(take_point, (me, code))
            result = "won" if cur.rowcount == 1 else "late"
        elif WRONG_ANSWER_GIVES_POINT_TO_OPPONENT:
            opponent = d["guest_id"] if me == d["host_id"] else d["host_id"]
            cur = conn.execute(take_point, (opponent, code))
            result = "wrong" if cur.rowcount == 1 else "closed"
        else:
            result = "wrong"
        advance(conn, code)
        return jsonify(result=result)


@app.route("/result/<code>")
@login_required
def result(code):
    with db() as conn:
        d, me = my_lobby(conn, code)
        d = advance(conn, code)
        if d["status"] == "waiting":
            return redirect(url_for("lobby", code=code))
        if d["status"] == "playing":
            return redirect(url_for("duel", code=code))
        rows = []
        for i in range(1, d["num_questions"] + 1):
            qrow = conn.execute("SELECT image_path, correct_option FROM questions WHERE id = ?",
                                (d[f"q{i}_id"],)).fetchone()
            w = d[f"w{i}_id"]
            rows.append({"no": i, "image": qrow["image_path"],
                         "correct": qrow["correct_option"].upper(),
                         "who": "You" if w == me else ("Opponent" if w else "Nobody")})
    my_pts, opp_pts = scores(d, me)
    opponent = d["guest_id"] if me == d["host_id"] else d["host_id"]
    with db() as conn:
        rec = conn.execute("SELECT host, host_xp, guest_xp FROM duels WHERE lobby_id = ?",
                           (d["id"],)).fetchone()
    xp_gain = None if rec is None else (rec["host_xp"] if rec["host"] == me else rec["guest_xp"])
    if d["winner"] is None:
        headline, outcome = "It's a draw", "draw"
    elif d["winner"] == me:
        headline, outcome = "You won!", "win"
    else:
        headline, outcome = "You lost", "loss"
    note = ""
    if d["finish_reason"] == "forfeit":
        note = ("Your opponent left the duel." if outcome == "win"
                else "You were away too long, so the duel ended." if outcome == "loss"
                else "Both players left.")
    return render_template("result.html", code=code, me=me, opponent=opponent or "Opponent",
                           my_pts=my_pts, opp_pts=opp_pts, headline=headline, outcome=outcome,
                           note=note, rows=rows, xp_gain=xp_gain)


# ---------------------------------------------------------------- XP, leaderboard, profile
def rank_of(conn, xp):
    """Position on the all-time leaderboard (ties share a rank). None until you have XP."""
    if not xp or xp <= 0:
        return None
    return conn.execute("SELECT COUNT(*) FROM users WHERE xp > ?", (xp,)).fetchone()[0] + 1


@app.route("/leaderboard")
@login_required
def leaderboard():
    me = session["username"]
    with db() as conn:
        rows = conn.execute(
            """SELECT username, xp,
                      (SELECT COUNT(*) FROM duels WHERE winner = users.username) AS wins
               FROM users WHERE xp > 0 ORDER BY xp DESC, username LIMIT 50""").fetchall()
        mine = conn.execute(
            """SELECT xp, (SELECT COUNT(*) FROM duels WHERE winner = users.username) AS wins
               FROM users WHERE username = ?""", (me,)).fetchone()
        my_xp = mine["xp"] if mine else 0
        my_rank = rank_of(conn, my_xp)
    board, rank, prev = [], 0, None
    for i, r in enumerate(rows, 1):
        if r["xp"] != prev:                 # equal XP shares the same rank
            rank, prev = i, r["xp"]
        board.append({"rank": rank, "username": r["username"], "xp": r["xp"],
                      "wins": r["wins"], "me": r["username"] == me})
    show_mine = my_rank is not None and not any(b["me"] for b in board)
    return render_template("leaderboard.html", board=board, show_mine=show_mine, me=me,
                           my_rank=my_rank, my_xp=my_xp, my_wins=mine["wins"] if mine else 0)


def duel_history(conn, username, limit=20):
    rows = conn.execute("SELECT * FROM duels WHERE host = ? OR guest = ? ORDER BY id DESC LIMIT ?",
                        (username, username, limit)).fetchall()
    history = []
    for r in rows:
        is_host = r["host"] == username
        history.append({
            "opponent": r["guest"] if is_host else r["host"],
            "mine": r["host_score"] if is_host else r["guest_score"],
            "theirs": r["guest_score"] if is_host else r["host_score"],
            "result": "Draw" if r["winner"] is None else ("Win" if r["winner"] == username else "Loss"),
            "subject": r["subject"],
            "syllabus": r["syllabus"],
            "date": r["finished_at"][:10],
            "xp": r["host_xp"] if is_host else r["guest_xp"],
            "forfeit": r["reason"] == "forfeit",
        })
    return history


def build_profile(conn, username):
    user = conn.execute("SELECT username, grade, xp FROM users WHERE username = ?",
                        (username,)).fetchone()
    if user is None:
        abort(404)
    st = conn.execute(
        """SELECT COUNT(*) AS played,
                  COALESCE(SUM(winner = :u), 0) AS wins,
                  COALESCE(SUM(winner IS NULL), 0) AS draws,
                  COALESCE(SUM(CASE WHEN host = :u THEN host_correct ELSE guest_correct END), 0) AS correct
           FROM duels WHERE host = :u OR guest = :u""", {"u": username}).fetchone()
    played, wins, draws = st["played"], st["wins"], st["draws"]
    return {"user": user, "rank": rank_of(conn, user["xp"]), "played": played, "wins": wins,
            "draws": draws, "losses": played - wins - draws,
            "win_rate": round(100 * wins / played) if played else 0,
            "correct": st["correct"], "history": duel_history(conn, username)}


@app.route("/profile")
@login_required
def profile():
    """Your own profile: includes private details (your class) and the XP per duel."""
    with db() as conn:
        data = build_profile(conn, session["username"])
    return render_template("profile.html", is_self=True, **data)


@app.route("/profile/<username>")
@login_required
def public_profile(username):
    """What other players see: no class, no private details."""
    if username == session["username"]:
        return redirect(url_for("profile"))
    with db() as conn:
        data = build_profile(conn, username)
    return render_template("profile.html", is_self=False, **data)


if __name__ == "__main__":
    check_schema()
    # debug=True is fine on localhost. Turn it OFF before sharing the site
    # through a tunnel or hosting it: debug mode lets visitors run code.
    app.run(host="127.0.0.1", port=5000, debug=True)
from flask import Flask, render_template, session, redirect, url_for, request, abort, jsonify
from flask_bcrypt import Bcrypt
import sqlite3 
import random
import time

app = Flask(__name__)
app.secret_key = '24e7d22ffb93686b630cad068bc5dd6ff638fc78bb13dbe3db890cf1af526ee4'
bcrypt = Bcrypt(app)

@app.before_request
def make_session_permanent():
    session.permanent = True

def make_code():
    return str(random.randint(1, 9999)).zfill(4)

def get_db():
    conn = sqlite3.connect("duel.db")
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn

def create_user(username, password, grade):
    password_hash = bcrypt.generate_password_hash(password).decode('utf-8')
    conn = get_db()
    try:
        conn.execute(
            "INSERT INTO users (username, password_hash, grade) VALUES (?, ?, ?)",
            (username, password_hash, grade),
        )
        conn.commit()
        return True
    except sqlite3.IntegrityError:
        return False          
    finally:
        conn.close()

def create_lobby(is_public, host_id, subject, num_questions):
    for _ in range(10):
        code = make_code()
        try:
            if num_questions == 1:
                conn = get_db()
                rows = conn.execute(
                "SELECT id, image_path FROM questions WHERE subject = ? ORDER BY RANDOM() LIMIT ?",
                (subject, num_questions),
                ).fetchall()

                ids = [row["id"] for row in rows]
                ids += [None] * (3 - len(ids)) 

                conn = get_db()
                conn.execute(
                """INSERT INTO lobbies (code, host_id, is_public, subject, num_questions, created_at, q1_id, q2_id, q3_id, )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (code, host_id, is_public, subject, num_questions, time.time, ids[0], ids[1], ids[2]),
                )
                conn.commit()
                break
            
        except sqlite3.IntegrityError:
            continue
    return code

@app.route("/")
def index():
    if 'username' in session:
       return redirect(url_for("home"))
    else:
        return redirect(url_for("q"))

@app.route("/q")
def q():
    return render_template("question.html")

@app.route("/signup")
def signup():
    return render_template("signup.html")

@app.route("/register", methods=['POST'])
def register():
    if create_user(request.form["username"], request.form["password"], request.form["class"]):
        session["username"] = request.form["username"]
        session['grade'] = request.form["class"]
        return redirect(url_for("home"))    
     
    error = "That username is taken."
    return render_template("signup.html", error=error)
    

@app.route("/login")
def login():
    return render_template("login.html")

@app.route("/validatelogin", methods=['POST'])
def validatelogin():
    conn = get_db()
    user = conn.execute(
        "SELECT password_hash,grade FROM users WHERE username = ?",
        (request.form["username"],),
    ).fetchone()
    conn.close()

    if user is None or not bcrypt.check_password_hash(user["password_hash"], request.form["password"]):
        error = "Wrong username or password."
        return render_template("login.html", error=error)
    else:
        session["username"] = request.form["username"]
        session["grade"] = user["grade"]
        return redirect(url_for("home"))

@app.route("/home")
def home():
    return render_template("home.html")

@app.route("/find")
def find():
    amount = request.form["amount"]
    subject = request.form["subject"]

    while True:
        conn = get_db()
        lobby = conn.execute(
        """SELECT id, code
        FROM lobbies
        WHERE is_public = 1
        AND subject = ?
        AND num_questions = ?
        AND status = 'waiting'
        AND guest_id IS NULL
        AND host_id != ?
        ORDER BY created_at
        LIMIT 1;""", (subject, amount, session["username"])
        ).fetchone()

        if lobby == None:
            lobby_code = create_lobby(host_id=session["username"],is_public=1)
            through_newlobby = True
        else:
            cur = conn.execute(
            """UPDATE lobbies
            SET guest_id = ?
            WHERE code = ? AND guest_id IS NULL AND status = 'waiting';""",
            (session["username"], lobby["code"]),)
            conn.commit()
            conn.close()

            if cur.rowcount == 1:
                through_newlobby = False
                break
            else:
                pass
        
    if through_newlobby:
        return redirect(f"lobby/{lobby_code}")
    else:
        return redirect(f"lobby/{lobby["code"]}")

@app.route("/lobby/<code>")
def lobby(code):
    return render_template("lobby.html", code=code)

@app.route("/api/lobby/<code>")
def lobbyAPI(code):
    conn = get_db()
    duel = conn.execute("SELECT * FROM lobbies WHERE code = ?", (code,)).fetchone()
    
    if duel["host_id"] == session["username"] or duel["guest_id"] == session["username"]:
        if duel["host_id"] == session["username"]:
            if duel["guest_id"] == None:
                return jsonify(status="No Opponent")
            else:
                conn.execute("UPDATE lobbies SET status = ? WHERE code = ?", ("playing", code))
                conn.commit()
                return jsonify(status="Opponent Found", start_at=time.time+10)
        
        if duel["guest_id"] == session["username"]:
            conn.execute("UPDATE lobbies SET guest_id = ? WHERE code = ?", (session["username"], code))
            conn.commit()
            return jsonify(status="Opponent Found", start_at=time.time+10) #opponent found, do redirect from frontend js
    else:
        return abort(404)

@app.route("/api/questions/<code>")
def questionsAPI(code):
    if duel is None:
        abort(404)

    conn = get_db()
    duel = conn.execute("SELECT * FROM lobbies WHERE code = ?", (code,)).fetchone()
    
    q1_id = duel["q1_id"]
    q2_id = duel["q2_id"]
    q3_id = duel["q3_id"]

    conn = get_db()
    q1 = conn.execute("""SELECT image_path, correct_option
            FROM questions
            WHERE id = ?
            LIMIT 1;""", (q1_id)).fetchone

    q2 = conn.execute("""SELECT image_path, correct_option
                FROM questions
                WHERE id = ?
                LIMIT 1;""", (q2_id)).fetchone

    q3 = conn.execute("""SELECT image_path, correct_option
                FROM questions
                WHERE id = ?
                LIMIT 1;""", (q3_id)).fetchone
    
    return jsonify(q1_image=q1["image_path"], q1_correct_option=q1["correct_option"],
                   q2_image=q2["image_path"], q2_correct_option=q2["correct_option"],
                   q3_image=q3["image_path"], q3_correct_option=q3["correct_option"])

@app.route("/api/duel/<code>/<q_no>")
def duelAPI(code, q_no):
    conn = get_db()
    duel = conn.execute("SELECT * FROM lobbies WHERE code = ?", (code,)).fetchone()

    if q_no == 1:
        if duel["w1_id"] == None:
            return jsonify(hasWon=False)
        else:
            return jsonify(hasWon=True)
    elif q_no == 2:   
        if duel["w2_id"] == None:
            return jsonify(hasWon=False)
        else:
            return jsonify(hasWon=True)
    else:
        if duel["w3_id"] == None:
            return jsonify(hasWon=False)
        else:
            return jsonify(hasWon=True)


@app.route("/duel/<code>")
def duel(code):
    return render_template("duel.html", code=code)

if __name__ == "__main__":
    app.run(debug=True)
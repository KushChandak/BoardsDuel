from flask import Flask, render_template, session, redirect, url_for, request
from flask_bcrypt import Bcrypt
import sqlite3 

app = Flask(__name__)
app.secret_key = '24e7d22ffb93686b630cad068bc5dd6ff638fc78bb13dbe3db890cf1af526ee4'
bcrypt = Bcrypt(app)

@app.before_request
def make_session_permanent():
    session.permanent = True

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
        return False          # username already taken
    finally:
        conn.close()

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

    

@app.route("/duel")
def duel():
    pass    

if __name__ == "__main__":
    app.run(debug=True)
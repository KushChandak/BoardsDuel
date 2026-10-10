from flask import Flask, render_template, session, redirect, url_for, request

app = Flask(__name__)
app.secret_key = b'abracadabra'

@app.route("/")
def index():
    if 'user' in session:
       return redirect(url_for("lobby"))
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
    username = request.form["username"]
    password = request.form["password"]
    grade = request.form["class"]

    #add to database here
    return redirect(url_for("lobby"))

@app.route("/login")
def login():
    return render_template("login.html")

@app.route("/lobby")
def lobby():
    return render_template("lobby.html")

@app.route("/leaderboard")
def leaderboard():
    pass

@app.route("/duel")
def duel():
    pass    

if __name__ == "__main__":
    app.run(debug=True)
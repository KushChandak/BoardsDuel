"""Give (or take away) admin rights. Run this on the server; the website can't do it.

    python make_admin.py yourname            make yourname an admin
    python make_admin.py yourname --remove   take admin rights away
    python make_admin.py --list              show the current admins

Run  python init_db.py  first, so the users table has the is_admin column.
"""
import os
import sqlite3
import sys

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
conn = sqlite3.connect(os.path.join(BASE_DIR, "duel.db"))
conn.row_factory = sqlite3.Row

cols = [r["name"] for r in conn.execute("PRAGMA table_info(users)")]
if "is_admin" not in cols or not conn.execute(
        "SELECT 1 FROM sqlite_master WHERE name = 'admin_log'").fetchone():
    sys.exit("The database is out of date. Run:  python init_db.py")

args = [a for a in sys.argv[1:] if not a.startswith("--")]
remove = "--remove" in sys.argv

if "--list" in sys.argv:
    names = [r["username"] for r in conn.execute("SELECT username FROM users WHERE is_admin = 1 ORDER BY username")]
    print("Admins:", ", ".join(names) if names else "(none)")
    sys.exit()

if len(args) != 1:
    sys.exit(__doc__)

username = args[0]
user = conn.execute("SELECT username, is_admin FROM users WHERE username = ?", (username,)).fetchone()
if user is None:
    sys.exit(f"No user called '{username}'. Register that account on the website first.")

new_value = 0 if remove else 1
if user["is_admin"] == new_value:
    sys.exit(f"{user['username']} is already {'a normal user' if remove else 'an admin'}.")

conn.execute("UPDATE users SET is_admin = ? WHERE username = ?", (new_value, user["username"]))
conn.execute("INSERT INTO admin_log (admin, action, target) VALUES ('cli', ?, ?)",
             ("remove_admin" if remove else "make_admin", user["username"]))
conn.commit()
print(f"{user['username']} is now {'a normal user' if remove else 'an admin'}.")
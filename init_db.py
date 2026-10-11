import sqlite3

conn = sqlite3.connect("duel.db")
conn.execute("PRAGMA foreign_keys = ON")

with open("database/schema.sql") as f:
    conn.executescript(f.read())

conn.commit()
conn.close()
print("Database created")
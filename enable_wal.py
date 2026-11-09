import sqlite3

conn = sqlite3.connect("duel.db")
print(conn.execute("PRAGMA journal_mode=WAL").fetchone()[0])
conn.close()
import sqlite3

conn = sqlite3.connect("duel.db")
conn.row_factory = sqlite3.Row

print("--- last 3 duels ---")
for r in conn.execute("""
    SELECT id, host, guest, subject, host_score, guest_score, winner, reason,
           host_xp, guest_xp, host_elo_before, host_elo_after,
           guest_elo_before, guest_elo_after
    FROM duels ORDER BY id DESC LIMIT 3"""):
    print(dict(r))

print("--- your ratings ---")
for r in conn.execute("SELECT * FROM ratings WHERE username = ?", ("YOUR_USERNAME",)):
    print(dict(r))
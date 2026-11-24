# duel-game

Flask + Flask-SocketIO quiz duel game. Routes, socket handlers and the realtime
loop live in `app.py`; schema in `database/schema.sql`; browser code in
`static/js/` and `templates/`. One database file: `duel.db` in the repo root.

## Run

- `python app.py` → http://127.0.0.1:5000 (Werkzeug dev server, `debug=True`).
- Turn `debug=False` in `app.py` before exposing the site; debug mode lets
  visitors run code.
- `python init_db.py` upgrades the schema of an existing DB (CREATE TABLE IF
  NOT EXISTS plus add-column helpers) — put new columns there.
  `--reset-games` drops `lobbies` and `answers`. `python putq.py` imports
  `questions.csv`. `python make_admin.py <name>` grants admin.
- A new column goes in three places: `database/schema.sql`, `init_db.py`, and
  app.py's runtime checks (`check_schema()`, `add_theme_column()` called from
  `check_account()`).

## Architecture

- Server-authoritative. `_realtime_loop()` calls `advance()` and pushes each
  player's own `build_state()` over Socket.IO; clients only render.
- `SocketIO(app, async_mode="threading", manage_session=True)`.
  Rooms: `user-<name>`, `duel-<code>`, `lobby-<code>`. The rooms dicts are in
  memory; the authoritative away data is the `host_away_since`/`guest_away_since`
  columns of the `lobbies` table — `_duel_hidden` holds only the sockets whose
  tab is hidden. No broker, no shared store.
- Client → server: `ping`, `sync`, `join_duel`, `join_lobby`, `away`.
  Server → client: `state`, `lobby`, `invites`, `unread`, `force_logout`,
  `duel_gone`, `duel_waiting`, `lobby_closed`.
- CSRF (verified in app.py): HTTP POSTs behind `verify_csrf()` are follow/unfollow,
  challenge, rematch, invite accept/decline, theme, feed actions (cheer, comment,
  delete, seen) and the admin actions. The session cookie is SameSite=Lax. The
  duel player actions — `duel_answer`, `duel_skip`, `duel_report`, `duel_react` —
  are not token-protected; nor are practice, notebook or daily POSTs. Player
  actions stay HTTP POSTs, not socket events.
- `/api/lobby`, `/api/invites`, `/api/feed/unread` are fallbacks only; don't add
  new polling endpoints.
- Socket handlers re-check auth/banned themselves (`_socket_me`,
  `_current_or_logout`): Flask `before_request` does not run for Socket.IO
  events.
- One socket per tab. `presence.js` owns `window.appSocket` (invites and the
  feed badge reuse it) and falls back to `/api/ping` if socket.io fails to load.
  `duel.js` opens its own socket because `duel.html` is standalone.
- Scripts are `defer`, so document order matters: `socket.io.min.js` must come
  before `presence.js` and any page script that calls `io(...)`.

## Don't

- Don't "convert" the local-only timers: `renderTimer` in `duel.js` (redraw
  only, 5×/s), the `daily.js` countdown, the `practice.js` clock. They never
  drive game state.
- Don't add DB schema changes casually; the WebSocket conversion added none.
- Don't trust client-sent state; recompute from `lobbies` + `answers`.
- Don't run more than one process/instance of the app (a second
  `python app.py`, a preforked/multi-worker server). `_duel_rooms`,
  `_lobby_rooms`, `_user_sids`, `_duel_hidden` and the realtime loop
  (`_realtime_loop`) are per-process memory, so a second process gets its own
  empty state, splits duels and runs its own ticker.
  Threads within the one process are fine — that's `async_mode="threading"`.

## Feature map

- Duels: `/duel/<code>`; API `/api/duel/<code>/...`: state, answer, skip, report, react. Invites: `/challenge/<username>`, `/api/invites`, accept/decline; rematch via `/result/<code>/rematch`.
- Leagues and leaderboard: `/leaderboard` (the board IS the league), `/league`; XP per duel on `/profile`.
- Solo practice: `/practice/solo`; practice bot: `/practice/bot` + `/duel/bot/start`.
- Notebook: `/notebook`; the rest is the `/api/notebook*` routes.
- Daily: `/api/daily`, `/api/daily/answer`.
- Feed: `/community`, `/api/feed`, plus `/api/feed/<id>/cheer`, comments and `/api/feed/seen`.
- Profile & follow: `/profile`, `/profile/<username>`, `/follow`/`/unfollow/<username>`.
- Admin: `/admin`, `/admin/player/<username>` (ban/unban/delete/review), `/admin/leagues/unlock`.

## Verify

- `python -m py_compile app.py` and `node --check <file>` on edited JS files.
- Start a bot duel and leave it alone: countdown → question → reveal →
  finished. If it advances, the ticker and pushes are healthy.
- Watch the server terminal: ticker failures log `realtime loop failed` /
  `duel realtime tick failed` and stay invisible in the UI.
- Manually: reload mid-duel (state resumes, no forfeit), background a tab
  >10 s (away warning), join a lobby (lands on `/duel/<code>` without reload).
- Finish a duel with two accounts, press Rematch: the invite popup (`duel_invites`,
  `/api/invites/<id>/accept|decline`) must appear on the other account, and accept
  and decline must both work.

/* The waiting screen of a DUEL INVITE (the lobby you land on after pressing Challenge).
 *
 * lobby.html loads this INSTEAD of lobby.js when the lobby was made for an invite, because
 * here there are more things to wait for than a joining player: the invited player can also
 * decline, or not answer in time. It asks GET /api/lobby/<code> about every 1.5 seconds. That
 * poll is also the heartbeat that tells the server you are still here: if you close this
 * page, the server cancels the invite (so a friend can't accept an invite from somebody who
 * left). So it keeps polling even when the tab is in the background.
 *
 * What the server says (see lobby_api in app.py):
 *   status "playing"                    -> they accepted: go to the duel
 *   status "waiting" + invite pending   -> keep waiting, invite.seconds_left counts down
 *   status "closed" + invite.status     -> "declined", "expired" or "cancelled"
 */
(function () {
  "use strict";

  var root = document.getElementById("inviteLobby");
  if (!root) return;

  var API = root.dataset.api;
  var DUEL = root.dataset.duel;
  var NAME = root.dataset.name;
  var POLL_MS = 1500;

  var title = document.getElementById("statusText");
  var left = document.getElementById("inviteLeft");
  var intro = document.getElementById("inviteIntro");
  var dots = document.getElementById("lobbyDots");
  var cancel = document.getElementById("lobbyCancel");
  var timerLine = document.getElementById("inviteTimer");
  var result = document.getElementById("inviteResult");
  var actions = document.getElementById("inviteActions");

  var endsAt = null;
  var finished = false;
  var timer = null;

  function showLeft() {
    if (endsAt === null || !left) return;
    left.textContent = Math.max(0, Math.ceil((endsAt - performance.now()) / 1000)) + "s";
  }

  function close(kind) {
    if (finished) return;
    finished = true;
    clearInterval(timer);
    var heading, text;
    if (kind === "declined") {
      heading = NAME + " declined";
      text = "They are not up for a duel right now. You can send another invite from their profile.";
    } else if (kind === "expired") {
      heading = NAME + " didn't answer";
      text = "The invite ran out of time. They may be offline or on another page.";
    } else {
      heading = "Invite cancelled";
      text = "This invite is no longer active.";
    }
    title.textContent = heading;
    result.textContent = text;
    result.hidden = false;
    [intro, dots, cancel, timerLine].forEach(function (e) { if (e) e.hidden = true; });
    actions.hidden = false;
  }

  function handle(d) {
    if (d.status === "playing") {
      finished = true;
      clearInterval(timer);
      title.textContent = NAME + " accepted";
      window.location.replace(DUEL);
      return;
    }
    if (d.status === "closed") { close((d.invite && d.invite.status) || "cancelled"); return; }
    if (d.invite && d.invite.status === "pending") {
      endsAt = performance.now() + d.invite.seconds_left * 1000;
      showLeft();
    }
  }

  function poll() {
    if (finished) return;
    fetch(API, { credentials: "same-origin", cache: "no-store", headers: { "Accept": "application/json" } })
      .then(function (r) {
        if (r.status === 404) return { status: "closed", invite: { status: "cancelled" } };
        if (r.status === 401) { window.location.href = "/login"; throw new Error("logged out"); }
        if (!r.ok) throw new Error("poll failed");
        return r.json();
      })
      .then(handle)
      .catch(function () { /* try again next time */ });
  }

  timer = setInterval(poll, POLL_MS);
  setInterval(showLeft, 500);
  poll();
})();

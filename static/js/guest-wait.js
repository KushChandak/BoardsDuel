// guest-wait.js -> static/js/guest-wait.js
// The waiting screen of a guest who opened a challenge link. Every 2 seconds it asks the server
// (GET /api/guest/<token>/status) how things stand. The server seats the guest as soon as the host is on
// the waiting page, and then answers {status: "playing", url} - this page moves to the duel.
(function () {
  "use strict";
  var box = document.getElementById("gw");
  if (!box) return;
  var statusUrl = box.dataset.status;
  var title = document.getElementById("gwTitle"), text = document.getElementById("gwText");
  var slow = document.getElementById("gwSlow"), end = document.getElementById("gwEnd");
  var started = Date.now(), timer = null, stopped = false;

  function finish(heading, message) {          // the challenge is over: stop asking, offer sign-up
    stopped = true; clearTimeout(timer);
    title.textContent = heading; text.textContent = message;
    slow.hidden = true; end.hidden = false;
    var dots = box.querySelector(".dots"); if (dots) dots.hidden = true;
  }

  function poll() {
    if (stopped) return;
    fetch(statusUrl, { credentials: "same-origin", cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) {
        if (d.status === "playing" && d.url) { stopped = true; window.location.replace(d.url); return; }
        if (d.status === "gone") return finish("Challenge cancelled", "This challenge isn't available any more.");
        if (d.status === "expired") return finish("Link expired", "Nobody started the duel in time. Ask your friend for a new link.");
        if (Date.now() - started > 45000) slow.hidden = false;
        timer = setTimeout(poll, 2000);
      })
      .catch(function () { timer = setTimeout(poll, 4000); });   // a lost connection: try again a bit later
  }
  poll();
  document.addEventListener("visibilitychange", function () {     // back from another app: ask at once
    if (!document.hidden && !stopped) { clearTimeout(timer); poll(); }
  });
})();

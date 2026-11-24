/* Shows the unread Community count on any element marked data-community-badge.
   presence.js opens the socket; the server pushes an "unread" event when the count changes.
   The Community page runs its own copy of this (community.js). */
(function () {
  "use strict";
  if (document.getElementById("cm")) return;      // the Community page has its own badge code
  var badges = document.querySelectorAll("[data-community-badge]");
  if (!badges.length) return;

  function apply(d) {
    if (!d || typeof d.unread !== "number") return;
    badges.forEach(function (b) {
      b.textContent = d.unread > 99 ? "99+" : String(d.unread);
      b.hidden = d.unread < 1;
    });
  }

  function load() {
    fetch("/api/feed/unread", { credentials: "same-origin" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(apply)
      .catch(function () {});
  }

  var socket = window.appSocket;
  if (socket) {
    socket.on("unread", apply);
    load();                                        // one snapshot, in case the socket is slow
  } else {
    load();
    setInterval(load, 30000);                      // fallback only
    document.addEventListener("visibilitychange", load);
  }
})();

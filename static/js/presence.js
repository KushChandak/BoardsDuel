// One socket per page. It keeps the player "online" (the same job the old /api/ping poll did),
// and the other scripts on the page (invites.js, community-badge.js) use window.appSocket for
// their push updates. The server also marks a player seen on every socket event.
(function () {
  "use strict";

  if (window.appSocket) return;

  // The socket.io client script is loaded just before this file. If it failed to load, fall
  // back to the old heartbeat so presence keeps working (the other scripts fall back too).
  if (typeof window.io !== "function") {
    setInterval(function () {
      if (document.hidden) return;
      fetch("/api/ping", { method: "POST", credentials: "same-origin", keepalive: true })
        .catch(function () {});
    }, 30000);
    return;
  }

  var INTERVAL = 30000;
  var lastPing = 0;
  var socket = window.io({ withCredentials: true });
  window.appSocket = socket;

  function ping() {
    lastPing = Date.now();
    socket.emit("ping");
  }

  function check() {
    if (!document.hidden && Date.now() - lastPing >= INTERVAL) ping();
  }

  socket.on("connect", function () {
    lastPing = Date.now();                      // the connect itself marks us seen
    socket.emit("sync");                        // refresh invites + unread after a reconnect
  });
  socket.on("force_logout", function () { window.location.href = "/login"; });

  setInterval(check, 5000);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) ping(); });
})();

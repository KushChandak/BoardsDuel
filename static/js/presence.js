// Presence heartbeat. Loading a page already tells the server you are here; this keeps
// telling it every 30 seconds while the tab is open and visible (so someone reading a page
// for a few minutes still shows as online). A hidden tab stops pinging, so it goes offline.
(function () {
  var INTERVAL = 30000;
  var lastPing = Date.now();
  var timer = null;

  function ping() {
    lastPing = Date.now();
    fetch("/api/ping", { method: "POST", credentials: "same-origin", keepalive: true })
      .then(function (r) { if (r.status === 401) stop(); })       // logged out: stop asking
      .catch(function () { /* offline for a moment: the next ping tries again */ });
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  timer = setInterval(function () { if (!document.hidden) ping(); }, INTERVAL);

  // coming back to the tab after a while: say so straight away
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden && timer && Date.now() - lastPing > INTERVAL) ping();
  });
})();

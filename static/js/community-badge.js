/* Shows the unread Community count on any element marked data-community-badge.
   (The Community page runs its own poll, so load this on the other pages.) */
(function () {
  "use strict";
  if (document.getElementById("cm")) return;      // the Community page polls by itself
  var badges = document.querySelectorAll("[data-community-badge]");
  if (!badges.length) return;
  function poll() {
    if (document.hidden) return;
    fetch("/api/feed/unread", { credentials: "same-origin" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || typeof d.unread !== "number") return;
        badges.forEach(function (b) {
          b.textContent = d.unread > 99 ? "99+" : String(d.unread);
          b.hidden = d.unread < 1;
        });
      })
      .catch(function () {});
  }
  poll();
  setInterval(poll, 30000);
  document.addEventListener("visibilitychange", poll);
})();
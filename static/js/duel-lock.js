/* duel-lock.js -> static/js/duel-lock.js
   DUELS ONLY. When a question first appears, the A-D options stay locked (padlock + countdown) until the server
   says the lock is over. The server decides: /api/duel/<code>/state sends "lock_left" (seconds), and
   /api/duel/<code>/answer refuses early answers, so this script is only the visual part.
   Load it in duel.html BEFORE duel.js:  <script src="{{ url_for('static', filename='js/duel-lock.js') }}" defer></script>
   It reads the state responses by itself, so duel.js does not need to change. */
(function () {
  if (window.__duelLock) return;
  window.__duelLock = true;

  var lockEnd = 0;                               // performance.now() time when the options unlock
  var SEL = ".opt";
  var LOCK = '<svg class="dl-lockico" viewBox="0 0 24 24" aria-hidden="true"><use href="#lg-lock"/></svg>';
  var PADLOCK = '<svg class="dl-lockico" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2" fill="currentColor"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

  // ---- read lock_left from the state polls (fetch and XHR)
  function take(url, text) {
    if (!/\/api\/duel\/[^/]+\/state/.test(url || "")) return;
    try {
      var d = JSON.parse(text);
      if (d && d.phase === "question" && typeof d.lock_left === "number") {
        lockEnd = d.lock_left > 0 ? performance.now() + d.lock_left * 1000 : 0;
      } else if (d && d.phase && d.phase !== "question") {
        lockEnd = 0;
      }
      tick();
    } catch (e) {}
  }
  if (window.fetch) {
    var of = window.fetch;
    window.fetch = function (input) {
      var url = typeof input === "string" ? input : (input && input.url) || "";
      var p = of.apply(this, arguments);
      if (/\/api\/duel\/[^/]+\/state/.test(url)) p.then(function (r) { r.clone().text().then(function (t) { take(url, t); }); }).catch(function () {});
      return p;
    };
  }
  var xo = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, url) {
    var self = this;
    this.addEventListener("load", function () { try { take(String(url), self.responseText); } catch (e) {} });
    return xo.apply(this, arguments);
  };

  // ---- look
  var css = document.createElement("style");
  css.textContent =
    ".dl-banner{display:flex;align-items:center;justify-content:center;gap:10px;margin:0 0 12px;padding:10px 14px;border-radius:12px;" +
    "background:color-mix(in srgb,var(--accent,#f5c542) 14%,transparent);border:1px solid color-mix(in srgb,var(--accent,#f5c542) 45%,var(--border,#444));" +
    "color:var(--text,#fff);font-weight:700;font-size:16px}" +
    ".dl-banner .dl-lockico{width:20px;height:20px;color:var(--accent,#f5c542)}" +
    ".dl-banner b{font-variant-numeric:tabular-nums;min-width:2.2ch;text-align:right}" +
    ".opt.dl-locked{position:relative;opacity:.55;filter:saturate(.6);cursor:not-allowed;pointer-events:none}" +
    ".opt.dl-locked .dl-lockico{position:absolute;right:12px;top:50%;width:20px;height:20px;margin-top:-10px;color:var(--muted,#aaa)}" +
    ".dl-shake{animation:dl-shake .35s}" +
    "@keyframes dl-shake{0%,100%{transform:none}25%{transform:translateX(-5px)}75%{transform:translateX(5px)}}";
  document.head.appendChild(css);

  var banner = null, wasLocked = false;
  function locked() { return performance.now() < lockEnd; }

  function tick() {
    var opts = document.querySelectorAll(SEL);
    if (!opts.length) return;
    if (locked()) {
      var left = Math.ceil((lockEnd - performance.now()) / 1000);
      opts.forEach(function (o) {
        if (!o.classList.contains("dl-locked")) { o.classList.add("dl-locked"); o.insertAdjacentHTML("beforeend", PADLOCK); }
      });
      var host = opts[0].parentElement;
      if (!banner || !banner.isConnected) {
        banner = document.createElement("div");
        banner.className = "dl-banner";
        banner.setAttribute("role", "status");
        banner.innerHTML = PADLOCK + '<span>Options unlock in <b></b>s</span>';
        host.parentElement.insertBefore(banner, host);
      }
      banner.hidden = false;
      banner.querySelector("b").textContent = left;
      wasLocked = true;
    } else if (wasLocked || document.querySelector(".opt.dl-locked")) {
      opts.forEach(function (o) {
        o.classList.remove("dl-locked");
        var i = o.querySelector(":scope > .dl-lockico"); if (i) i.remove();
      });
      if (banner) banner.hidden = true;
      wasLocked = false;
    }
  }
  setInterval(tick, 100);

  // ---- block answering while locked (clicks and the A-D / 1-4 keys)
  function nudge() { if (banner) { banner.classList.remove("dl-shake"); void banner.offsetWidth; banner.classList.add("dl-shake"); } }
  document.addEventListener("click", function (e) {
    if (locked() && e.target.closest && e.target.closest(SEL)) { e.stopImmediatePropagation(); e.preventDefault(); nudge(); }
  }, true);
  document.addEventListener("keydown", function (e) {
    if (locked() && /^[a-dA-D1-4]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) { e.stopImmediatePropagation(); e.preventDefault(); nudge(); }
  }, true);
})();

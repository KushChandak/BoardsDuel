// Result screen: numbers count up and bars fill in. Everything is driven by data attributes:
//   data-count="to"  data-from="start"  data-sign="1" (show +)  data-delay="ms"
//   .rs-anim data-to="percent"  data-delay="ms"   (width goes from its inline value to data-to)
(function () {
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var ease = function (t) { return 1 - Math.pow(1 - t, 3); };
  function fmt(n, sign) { n = Math.round(n); return (sign && n > 0 ? "+" : "") + n; }

  document.querySelectorAll("[data-count]").forEach(function (el) {
    var to = +el.dataset.count, from = el.dataset.from === undefined ? 0 : +el.dataset.from,
        sign = !!el.dataset.sign, delay = +(el.dataset.delay || 350);
    if (reduce || from === to) { el.textContent = fmt(to, sign); return; }
    el.textContent = fmt(from, sign);
    setTimeout(function () {
      var t0 = null, dur = 1100;
      requestAnimationFrame(function tick(now) {
        if (t0 === null) t0 = now;
        var p = Math.min(1, (now - t0) / dur);
        el.textContent = fmt(from + (to - from) * ease(p), sign);
        if (p < 1) requestAnimationFrame(tick); else el.textContent = fmt(to, sign);
      });
    }, delay);
  });

  document.querySelectorAll(".rs-anim").forEach(function (el) {
    var go = function () { el.style.width = el.dataset.to + "%"; };
    if (reduce) go(); else setTimeout(go, +(el.dataset.delay || 600));
  });

  // week timer (server sends the seconds left)
  var t = document.getElementById("leagueTimer");
  if (t && t.dataset.seconds) {
    var end = Date.now() + Number(t.dataset.seconds) * 1000;
    (function show() {
      var s = Math.max(0, Math.round((end - Date.now()) / 1000));
      var d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
      t.textContent = s >= 3600 ? (d ? d + "d " : "") + h + "h " + m + "m" : m + "m " + (s % 60) + "s";
      if (s > 0) setTimeout(show, 1000);
    })();
  }

  // red flag on the question review: report a wrong question / answer key to the admins
  document.querySelectorAll(".qreport[data-qid]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      if (btn.dataset.reported === "1" || btn.disabled) return;
      btn.disabled = true;
      fetch("/api/questions/" + btn.dataset.qid + "/report", { method: "POST" })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { status: r.status, data: d }; }); })
        .then(function (res) {
          if (res.status === 200) {
            btn.dataset.reported = "1";
            btn.classList.add("reported");
            btn.setAttribute("aria-pressed", "true");
            btn.setAttribute("aria-label", "Question reported");
            btn.title = "Reported - thanks";
          } else {
            btn.disabled = false;                  // let them try again
          }
        })
        .catch(function () { btn.disabled = false; });
    });
  });
})();

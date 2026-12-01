// Result screen: blocks fade in one after another (see --d on .rs-rise in result.html), and each number counts up /
// each bar fills only once ITS block has appeared. Motion is always on (reduced-motion is ignored on purpose).
//   data-count="to"  data-from="start"  data-sign="1" (show +)  data-delay="extra ms after its block appears"
//   .rs-anim data-to="percent"  (width goes from its inline value to data-to)
(function () {
  var ease = function (t) { return 1 - Math.pow(1 - t, 4); };      // fast start, long slow finish
  function fmt(n, sign) { n = Math.round(n); return (sign && n > 0 ? "+" : "") + n; }
  function endText(n, sign) { return sign && Math.round(n) === 0 ? "+0" : fmt(n, sign); }   // a zero change reads "+0"
  function clamp(lo, v, hi) { return Math.max(lo, Math.min(hi, v)); }

  // when does this element's block finish fading in? (its --d plus the fade time)
  function startAt(el, extra) {
    var host = el.closest(".rs-rise"), d = 0;
    if (host) d = parseFloat(getComputedStyle(host).getPropertyValue("--d")) || 0;
    return d + 450 + (+extra || 0);
  }
  // one shared duration for everything in the Elo card, so the number and the bars arrive together;
  // a bigger rating change takes longer
  var deltaEl = document.querySelector(".rs-elo [data-count][data-sign]");
  var eloDur = deltaEl ? clamp(1000, 800 + Math.abs(+deltaEl.dataset.count) * 50, 2200) : 1500;

  function run(dur, step, done) {
    var t0 = null;
    requestAnimationFrame(function tick(now) {
      if (t0 === null) t0 = now;
      var p = Math.min(1, (now - t0) / dur);
      step(ease(p));
      if (p < 1) requestAnimationFrame(tick); else if (done) done();
    });
  }

  // XP earned and the Elo change: when it is exactly 0 the number punches toward you and settles back,
  // so "nothing gained" is something you see, not just a 0. (A rating LOSS does not animate.)
  function isGain(el) { return el.id === "xpNum" || el.classList.contains("rs-delta"); }
  function slam(el) {
    el.classList.remove("rs-nogain");
    void el.offsetWidth;                      // restart the animation if it already ran
    el.classList.add("rs-nogain");
  }
  function nudge(el) {
    slam(el.closest(".rs-xpbig") || el.closest(".rs-elorow") || el);       // "+0 XP" / the rating and its change move as one
  }

  document.querySelectorAll("[data-count]").forEach(function (el) {
    var to = +el.dataset.count, from = el.dataset.from === undefined ? 0 : +el.dataset.from, sign = !!el.dataset.sign;
    var flat = isGain(el) && to === 0;
    if (from === to) {
      el.textContent = endText(to, sign);
      if (flat) setTimeout(function () { nudge(el); }, startAt(el, el.dataset.delay) + 250);
      return;
    }
    var dur = el.closest(".rs-elo") ? eloDur : clamp(700, 600 + Math.abs(to - from) * 20, 1900);
    el.textContent = fmt(from, sign);
    setTimeout(function () {
      run(dur, function (e) { el.textContent = fmt(from + (to - from) * e, sign); },
          function () { el.textContent = endText(to, sign); if (flat) nudge(el); });
    }, startAt(el, el.dataset.delay));
  });

  // progress bars: they really travel from where you started to where you ended, slower for a longer way
  document.querySelectorAll(".rs-anim").forEach(function (el) {
    var from = parseFloat(el.style.width) || 0, to = +el.dataset.to;
    if (from === to) return;
    var dur = el.closest(".rs-eprog") ? Math.max(eloDur, 2400) : el.closest(".rs-elo") ? eloDur : clamp(700, 600 + Math.abs(to - from) * 30, 1900);
    setTimeout(function () {
      run(dur, function (e) { el.style.width = (from + (to - from) * e) + "%"; }, function () {
        el.style.width = to + "%";
        // the Elo card's main bar is full: promo.js (if this duel earned a promotion) takes over from here
        if (el.closest(".rs-eprog")) document.dispatchEvent(new Event("rs-bar-full"));
      });
    }, startAt(el, el.dataset.delay));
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

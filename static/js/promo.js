// Rank promotion (human duels only). The server marks the Elo card with data-promo-from / data-promo-to when THIS duel
// earned a promotion (from 0 = the placement just finished). Order of events:
//   1. the rating card appears and its bar fills up to the top of the tier you are leaving (result.js)
//   2. only then: the page blurs, your current rank floats in, trembles (anticipation) and turns into the next rank
//   3. under the blur the card is swapped to the new rank; when the overlay fades the new bar fills from zero
// Motion is always on (reduced-motion is ignored on purpose). Played once per duel (localStorage).
(function () {
  "use strict";
  var card = document.getElementById("eloCard");
  var tpl = document.getElementById("promoPost");
  if (!card || !tpl || card.dataset.promoTo === undefined) return;

  var FROM = +card.dataset.promoFrom, TO = +card.dataset.promoTo;
  var NAMES = ["Unranked", "Aspirant", "Challenger", "Contender", "Expert", "Master"];
  var FROM_NAME = card.dataset.promoFromName || NAMES[FROM], TO_NAME = card.dataset.promoToName || NAMES[TO];
  var key = "jd-promo-" + (card.dataset.promoKey || "");
  var seen = false;
  try { seen = localStorage.getItem(key) === "1"; } catch (e) {}
  if (/[?&]promo=1\b/.test(location.search)) seen = false;      // add ?promo=1 to the result URL to watch it again

  var CARD_IN = 3450;                                   // the Elo card has faded in (its --d plus the fade)
  var SMOOTH_COLORS = false;                            // true = fade the tier colours over time (looks the same but repaints the whole stage every frame)
  var KSCALE = [1, 1, 1, 0.8, 0.9, 0.9];                // how much each tier's symbol is scaled inside the badge box (see _elo_icons.html)

  /* ---------------------------------------------------------------- helpers */
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function ease4(t) { return 1 - Math.pow(1 - t, 4); }
  function done(anim) { return anim.finished.then(function () { return anim; }, function () { return anim; }); }

  // the card after the promotion: copy each prepared piece over its old one
  function swapIn() {
    tpl.content.querySelectorAll("[data-swap]").forEach(function (src) {
      var dst = document.querySelector(src.getAttribute("data-swap"));
      if (!dst) return;
      dst.className = src.className;
      dst.innerHTML = src.innerHTML;
    });
  }
  // bars of the new tier go from where they start to where they end
  function fillBars(root, animate) {
    root.querySelectorAll(".rs-anim").forEach(function (el) {
      var from = parseFloat(el.style.width) || 0, to = +el.dataset.to;
      if (!animate || from === to) { el.style.width = to + "%"; return; }
      var t0 = null, dur = 1700;
      requestAnimationFrame(function tick(now) {
        if (t0 === null) t0 = now;
        var p = Math.min(1, (now - t0) / dur);
        el.style.width = (from + (to - from) * ease4(p)) + "%";
        if (p < 1) requestAnimationFrame(tick);
      });
    });
  }
  // the new badge lands on the card
  function settleCard() {
    var ic = card.querySelector("#eloSwap .el-icon.big");
    if (ic) ic.animate([
      { transform: "scale(1.55)", opacity: 0, filter: "drop-shadow(0 0 26px var(--el2))" },
      { transform: "scale(0.94)", opacity: 1, filter: "drop-shadow(0 0 18px var(--el2))", offset: 0.62 },
      { transform: "scale(1)", opacity: 1, filter: "drop-shadow(0 0 0 transparent)" }
    ], { duration: 1100, easing: "cubic-bezier(.3,.7,.3,1)" });
    ["#eloPillSlot", "#heroTier", "#ratingCur"].forEach(function (sel) {
      var el = document.querySelector(sel);
      if (el && sel !== "#heroTier" && sel !== "#eloPillSlot") el.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 800, easing: "ease-out" });
    });
    document.querySelectorAll("#eloPillSlot > *, #heroTier > *").forEach(function (el) {
      el.animate([{ transform: "scale(1.25)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: 700, easing: "cubic-bezier(.3,1.3,.5,1)" });
    });
    fillBars(card.querySelector("#eloSwap"), true);
  }

  if (seen) {                                           // reload / coming back later: just show the new rank
    swapIn();
    fillBars(card.querySelector("#eloSwap"), false);
    return;
  }

  /* ---------------------------------------------------------------- the rank drawing (parts that can each be animated) */
  var HEX_O = "M32 3 57 17.5v29L32 61 7 46.5v-29z", HEX_I = "M32 8.2 52.5 20.1v23.8L32 55.8 11.5 43.9V20.1z";
  var CHEV = "M23 0 32 -9 41 0v5L32 -4 23 5z";
  var STAR = "M32 18 35.6 28 46.3 28.4 37.9 34.9 40.8 45.1 32 39.2 23.2 45.1 26.1 34.9 17.7 28.4 28.4 28z";
  var CROWN = "M18 43V25l7.5 7L32 19l6.5 13 7.5-7v18z";

  function pv(name, x, y, inner) {                       // a group that can be scaled / rotated / moved around (x, y)
    return '<g transform="translate(' + x + " " + y + ')"><g class="pv ' + name + '"><g transform="translate(' + (-x) + " " + (-y) + ')">' + inner + "</g></g></g>";
  }
  function rays(n, top, w, extra) {
    var s = "";
    for (var i = 0; i < n; i++) s += '<path d="M32 ' + top + " " + (32 + w) + " 32 " + (32 - w) + ' 32z" transform="rotate(' + (i * 360 / n) + ' 32 32)"/>';
    return s;
  }
  var WING = '<use href="#el-wing" style="fill:var(--pe2)"/><use href="#el-wing" style="fill:var(--pe1)" transform="translate(55 40) scale(.68) translate(-55 -40)"/>';
  var GOLD = "#ffe9a0";

  function grad(id, c) {                                  // a soft glow without a blur filter (filters are slow when animated)
    return '<radialGradient id="' + id + '"><stop offset="0" style="stop-color:' + c + ';stop-opacity:.9"/><stop offset=".5" style="stop-color:' + c +
      ';stop-opacity:.45"/><stop offset="1" style="stop-color:' + c + ';stop-opacity:0"/></radialGradient>';
  }
  function rigSVG() {
    var master = pv("m", 32, 32,
      pv("aA", 32, 32, '<g class="el-aura"><circle cx="32" cy="32" r="40" fill="url(#prgA)"/></g>') +
      pv("aB", 32, 32, '<g class="el-aura el-aura2"><circle cx="32" cy="32" r="31" fill="url(#prgB)"/></g>') +
      pv("aC", 32, 32, '<g class="el-aura el-aura3"><circle cx="32" cy="32" r="21" fill="url(#prgC)"/></g>') +
      pv("rS", 32, 32, '<g class="el-rays el-rays-s" style="fill:var(--pe1)">' + rays(8, -8, 2) + "</g>") +
      pv("rG", 32, 32, '<g class="el-rays" style="fill:' + GOLD + '">' + rays(12, -12, 2.4) + "</g>") +
      pv("wB", 32, 38,
        '<g transform="translate(32 38) scale(.95) translate(-32 -38)">' +
        '<g class="el-flap-r el-slow"><use href="#el-wing" style="fill:var(--pe2);opacity:.6" transform="translate(55 38) rotate(42) translate(-55 -38)"/></g>' +
        '<g class="el-flap-l el-slow"><g transform="translate(64 0) scale(-1 1)"><use href="#el-wing" style="fill:var(--pe2);opacity:.6" transform="translate(55 38) rotate(42) translate(-55 -38)"/></g></g></g>') +
      pv("wF", 32, 36,
        '<g class="el-flap-r">' + WING + "</g>" +
        '<g class="el-flap-l"><g transform="translate(64 0) scale(-1 1)">' + WING + "</g></g>") +
      pv("hx", 32, 32,
        '<path style="fill:var(--pe2)" d="' + HEX_O + '"/><path style="fill:var(--pe1)" d="' + HEX_I + '"/>' +
        '<g clip-path="url(#el-clip)" pointer-events="none"><g class="el-shine"><rect x="0" y="-10" width="18" height="90" fill="url(#el-shine-grad)" transform="skewX(-22)"/></g></g>') +
      pv("c0", 32, 0, '<path style="fill:var(--ped)" d="' + CHEV + '"/>') +
      pv("c1", 32, 0, '<path style="fill:var(--ped)" d="' + CHEV + '"/>') +
      pv("c2", 32, 0, '<path style="fill:var(--ped)" d="' + CHEV + '"/>') +
      pv("st", 32, 31, '<path style="fill:var(--ped)" d="' + STAR + '"/>') +
      pv("cr", 32, 32, '<path style="fill:var(--ped)" d="' + CROWN + '"/><circle cx="25.5" cy="32" r="1.8" fill="' + GOLD + '"/><circle cx="32" cy="19" r="1.8" fill="' + GOLD + '"/><circle cx="38.5" cy="32" r="1.8" fill="' + GOLD + '"/>') +
      '<g class="pv hl"><g class="el-halo">' +
        '<ellipse cx="32" cy="-6" rx="19" ry="5" style="fill:none;stroke:#ffd86b;stroke-width:6;opacity:.35"/>' +
        '<ellipse cx="32" cy="-6" rx="19" ry="5" style="fill:none;stroke:#ffd86b;stroke-width:2.8"/>' +
        '<ellipse cx="32" cy="-6" rx="19" ry="5" style="fill:none;stroke:#fff;stroke-width:1"/>' +
        '<ellipse cx="32" cy="-6" rx="12" ry="2.9" style="fill:none;stroke:#fff6c8;stroke-width:1.2;opacity:.8"/></g></g>'
    );
    var defs = "<defs>" + grad("prgA", "var(--pe1)") + grad("prgB", GOLD) + grad("prgC", "#fff") + "</defs>";
    return '<svg class="pr-svg" viewBox="0 0 64 64" aria-hidden="true">' + defs + master + "</svg>";
  }
  var OUTLINE = '<svg class="pr-svg" viewBox="0 0 64 64" aria-hidden="true"><path d="' + HEX_O + '" fill="rgba(255,255,255,.06)" stroke="rgba(255,255,255,.6)" stroke-width="1.6" stroke-dasharray="3.2 3.2" stroke-linejoin="round"/></svg>';

  // what every part looks like in each tier (0 = unranked). o = opacity, s = scale, r = rotation, y = offset
  function STATE(t) {
    var on = function (c) { return c ? 1 : 0; };
    return {
      m:  { s: KSCALE[t] },
      aA: { o: [0, 0, 0, 0.8, 1, 1][t], s: [0.4, 0.4, 0.4, 0.8, 0.88, 1][t] },
      aB: { o: [0, 0, 0, 0.5, 1, 1][t], s: [0.3, 0.3, 0.3, 0.65, 0.85, 1][t] },
      aC: { o: on(t === 5), s: t === 5 ? 1 : 0.3 },
      rS: { o: on(t === 4), s: t === 4 ? 1 : 0.6, r: t === 4 ? 0 : -40 },
      rG: { o: on(t === 5), s: t === 5 ? 1 : 0.6, r: t === 5 ? 0 : -30 },
      wB: { o: on(t === 5), s: t === 5 ? 1 : 0.5 },
      wF: { o: on(t >= 4), s: t === 4 ? 0.95 : t === 5 ? 1.12 : 0.4 },
      hl: { o: on(t === 5), y: t === 5 ? 0 : -26 },
      c0: { o: on(t >= 1 && t <= 3), y: [32, 34, 30, 26, 32, 32][t], s: t >= 1 && t <= 3 ? 1 : 0.2 },
      c1: { o: on(t === 2 || t === 3), y: [32, 44, 38, 34, 32, 32][t], s: t === 2 || t === 3 ? 1 : 0.2 },
      c2: { o: on(t === 3), y: [32, 50, 50, 42, 32, 32][t], s: t === 3 ? 1 : 0.2 },
      st: { o: on(t === 4), s: t === 4 ? 1 : 0.2, r: t === 4 ? 0 : t < 4 ? -140 : 80 },
      cr: { o: on(t === 5), s: t === 5 ? 1 : 0.3 },
      hx: { o: on(t >= 1) }
    };
  }
  // when each part moves during a change (ms): arriving parts come in this order, leaving parts go quickly
  var TIMING = {
    m: { d: 0, t: 1200 }, aA: { d: 120, t: 1100 }, aB: { d: 260, t: 1100 }, aC: { d: 420, t: 1000 },
    rS: { d: 380, t: 1100 }, rG: { d: 480, t: 1100 }, wB: { d: 380, t: 1100 }, wF: { d: 160, t: 1250 },
    hl: { d: 760, t: 1100 }, c0: { d: 0, t: 800 }, c1: { d: 160, t: 800 }, c2: { d: 300, t: 800 },
    st: { d: 340, t: 1100 }, cr: { d: 340, t: 1000 }, hx: { d: 0, t: 600 }
  };
  function tf(o) { return "translate(0px," + (o.y || 0) + "px) rotate(" + (o.r || 0) + "deg) scale(" + (o.s == null ? 1 : o.s) + ")"; }
  function op(o) { return o.o == null ? 1 : o.o; }
  function put(parts, st) {
    Object.keys(st).forEach(function (k) {
      var el = parts[k]; if (!el) return;
      el.style.transform = tf(st[k]); el.style.opacity = op(st[k]);
    });
  }
  function morph(parts, A, B) {                           // every part glides from state A to state B, staggered
    var jobs = [];
    Object.keys(B).forEach(function (k) {
      var el = parts[k], fa = A[k], fb = B[k];
      if (!el || !fa || JSON.stringify(fa) === JSON.stringify(fb)) return;
      var rule = TIMING[k] || { d: 0, t: 900 };
      var arriving = fb.o == null ? true : fb.o >= fa.o;
      var a = el.animate([{ transform: tf(fa), opacity: op(fa) }, { transform: tf(fb), opacity: op(fb) }], {
        duration: arriving ? rule.t : Math.min(rule.t, 650),
        delay: arriving ? rule.d : Math.round(rule.d * 0.2),
        easing: arriving ? "cubic-bezier(.22,1.18,.36,1)" : "cubic-bezier(.55,0,.35,1)",
        fill: "both"
      });
      jobs.push(done(a).then(function () { el.style.transform = tf(fb); el.style.opacity = op(fb); a.cancel(); }));
    });
    return Promise.all(jobs);
  }

  /* ---------------------------------------------------------------- colours */
  function palette() {
    var out = [{ a: "#b9c1cd", b: "#7f8895", d: "#3a424d" }];
    for (var i = 1; i <= 5; i++) {                        // read them from game.css so every theme is right
      var p = document.createElement("div");
      p.className = "el-" + i; p.style.display = "none";
      document.body.appendChild(p);
      var cs = getComputedStyle(p);
      out.push({ a: cs.getPropertyValue("--el1").trim(), b: cs.getPropertyValue("--el2").trim(), d: cs.getPropertyValue("--eld").trim() });
      p.remove();
    }
    return out;
  }
  function setColors(stage, c) { stage.style.setProperty("--pe1", c.a); stage.style.setProperty("--pe2", c.b); stage.style.setProperty("--ped", c.d); }
  function fadeColors(stage, c0, c1, dur, delay) {
    if (!SMOOTH_COLORS) return sleep((delay || 0) + 220).then(function () { setColors(stage, c1); });   // one swap while the white flash is at its peak
    var a = stage.animate([{ "--pe1": c0.a, "--pe2": c0.b, "--ped": c0.d }, { "--pe1": c1.a, "--pe2": c1.b, "--ped": c1.d }],
      { duration: dur, delay: delay || 0, easing: "cubic-bezier(.45,.05,.3,1)", fill: "both" });
    return done(a).then(function () { setColors(stage, c1); a.cancel(); });
  }

  /* ---------------------------------------------------------------- effects */
  function particle(fx, cls) { var p = document.createElement("i"); p.className = "pr-p" + (cls ? " " + cls : ""); fx.appendChild(p); return p; }
  function gather(fx, S, n, span) {                      // little lights drawn into the rank while it trembles
    for (var i = 0; i < n; i++) (function (i) {
      var p = particle(fx), ang = rand(0, Math.PI * 2), R = S * rand(0.8, 1.3), sz = rand(3, 6.5);
      p.style.width = p.style.height = sz + "px"; p.style.margin = (-sz / 2) + "px 0 0 " + (-sz / 2) + "px";
      var a = p.animate([
        { transform: "translate(" + Math.cos(ang) * R + "px," + Math.sin(ang) * R + "px) scale(1)", opacity: 0 },
        { opacity: 0.95, offset: 0.35 },
        { transform: "translate(" + Math.cos(ang + 0.9) * R * 0.08 + "px," + Math.sin(ang + 0.9) * R * 0.08 + "px) scale(.3)", opacity: 0 }
      ], { duration: rand(750, 1000), delay: (i / n) * span, easing: "cubic-bezier(.5,0,.8,.5)", fill: "both" });
      done(a).then(function () { p.remove(); });
    })(i);
  }
  function burst(fx, S, n, gold) {                       // light thrown outwards at the moment of change
    for (var i = 0; i < n; i++) (function (i) {
      var p = particle(fx, Math.random() < 0.3 ? "sq" : ""), ang = (i / n) * Math.PI * 2 + rand(-0.25, 0.25), R = S * rand(0.6, 1.2), sz = rand(3, 8.5);
      p.style.width = p.style.height = sz + "px"; p.style.margin = (-sz / 2) + "px 0 0 " + (-sz / 2) + "px";
      if (gold && Math.random() < 0.55) p.style.background = "radial-gradient(circle," + GOLD + " 0 40%,transparent 72%)";
      else if (Math.random() < 0.3) p.style.background = "radial-gradient(circle,#fff 0 40%,transparent 72%)";
      var a = p.animate([
        { transform: "translate(0,0) scale(.4) rotate(0deg)", opacity: 1 },
        { opacity: 1, offset: 0.35 },
        { transform: "translate(" + Math.cos(ang) * R + "px," + Math.sin(ang) * R + "px) scale(1) rotate(" + rand(-200, 200) + "deg)", opacity: 0 }
      ], { duration: rand(1000, 1700), delay: rand(0, 120), easing: "cubic-bezier(.12,.7,.2,1)", fill: "both" });
      done(a).then(function () { p.remove(); });
    })(i);
  }
  function shockwave(ring, delay, big) {
    return done(ring.animate([
      { transform: "scale(.55)", opacity: 0.9 }, { transform: "scale(" + (big ? 3 : 2.3) + ")", opacity: 0 }
    ], { duration: 1300, delay: delay, easing: "cubic-bezier(.15,.6,.3,1)", fill: "both" }));
  }
  function flash(el, peak) {
    return done(el.animate([{ opacity: 0 }, { opacity: peak, offset: 0.2 }, { opacity: 0 }], { duration: 1100, easing: "ease-out", fill: "both" }));
  }
  function vibrate(shake, glow, dur, S) {                 // smooth trembling that builds up: a rising wobble, not a random jitter
    return new Promise(function (resolve) {
      var t0 = null, last = 0, p1 = 0, p2 = 0, p3 = 0, lastT = "none";
      requestAnimationFrame(function tick(now) {
        if (t0 === null) { t0 = now; last = now; }
        var dt = Math.min(0.05, (now - last) / 1000); last = now;
        var p = Math.min(1, (now - t0) / dur), f = 4 + 11 * p * p;
        p1 += 6.2832 * f * dt; p2 += 6.2832 * f * 1.31 * dt; p3 += 6.2832 * f * 0.83 * dt;
        var a = (0.004 + 0.026 * p * p) * S;
        lastT = "translate(" + a * Math.sin(p1) + "px," + a * 0.7 * Math.sin(p2) + "px) rotate(" + a * 0.1 * Math.sin(p3) + "deg) scale(" + (1 + 0.05 * p * p) + ")";
        shake.style.transform = lastT;
        glow.style.opacity = (0.12 + 0.78 * p).toFixed(3);
        glow.style.transform = "scale(" + (0.8 + 0.4 * p) + ")";
        if (p < 1) requestAnimationFrame(tick); else resolve(lastT);
      });
    });
  }

  /* ---------------------------------------------------------------- the overlay */
  function build(pal) {
    var o = document.createElement("div");
    o.className = "promo"; o.setAttribute("role", "dialog"); o.setAttribute("aria-modal", "true"); o.setAttribute("aria-label", "Promotion");
    var kicker = FROM === 0 ? "Placement complete" : "Promotion";
    o.innerHTML =
      '<div class="pr-scrim"></div>' +
      '<div class="pr-body">' +
        '<p class="pr-kicker">' + kicker + "</p>" +
        '<div class="pr-stage">' +
          '<div class="pr-glow"></div><div class="pr-ring"></div><div class="pr-ring"></div>' +
          '<div class="pr-outline">' + OUTLINE + "</div>" +
          '<div class="pr-shake"><div class="pr-punch"><div class="pr-rig">' + rigSVG() + "</div>" +
            '<div class="pr-bandclip"><div class="pr-band"></div></div></div></div>' +
          '<div class="pr-flash"></div><div class="pr-fx"></div>' +
        "</div>" +
        '<div class="pr-names"><span class="pr-name old"></span><span class="pr-name new"></span></div>' +
        '<p class="pr-sub"></p>' +
        '<p class="pr-tap">Tap to continue</p>' +
      "</div>";
    document.body.appendChild(o);
    var q = function (s) { return o.querySelector(s); };
    var r = {
      root: o, scrim: q(".pr-scrim"), bodyEl: q(".pr-body"), stage: q(".pr-stage"), glow: q(".pr-glow"), flash: q(".pr-flash"),
      rings: o.querySelectorAll(".pr-ring"), fx: q(".pr-fx"), outline: q(".pr-outline"), shake: q(".pr-shake"), punch: q(".pr-punch"),
      rig: q(".pr-rig"), band: q(".pr-band"), bandclip: q(".pr-bandclip"), oldName: q(".pr-name.old"), newName: q(".pr-name.new"),
      sub: q(".pr-sub"), tap: q(".pr-tap"), parts: {}
    };
    ["m", "aA", "aB", "aC", "rS", "rG", "wB", "wF", "hl", "c0", "c1", "c2", "st", "cr", "hx"].forEach(function (k) { r.parts[k] = o.querySelector(".pv." + k); });
    r.oldName.textContent = FROM_NAME; r.newName.textContent = TO_NAME;
    r.oldName.style.color = FROM === 0 ? "rgba(255,255,255,.78)" : pal[FROM].a;
    r.newName.style.color = pal[TO].a;
    r.sub.textContent = (card.dataset.subject || "") + " rating \u00b7 " + (card.dataset.rating || "");
    return r;
  }

  /* ---------------------------------------------------------------- the show */
  function play() {
    var pal = palette(), ui = build(pal), parts = ui.parts, S = ui.stage.offsetWidth || 220;
    var tapReady = false, tapResolve;
    var tapped = new Promise(function (r) { tapResolve = r; });
    function tap() { if (tapReady) tapResolve(); }
    ui.root.addEventListener("click", tap);
    function onKey(e) { if (e.key === "Escape" || e.key === "Enter" || e.key === " ") tap(); }
    document.addEventListener("keydown", onKey);
    document.body.classList.add("rg-lock", "promo-open");

    function close() {
      document.removeEventListener("keydown", onKey);
      return Promise.all([
        done(ui.scrim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 800, easing: "ease-in-out", fill: "forwards" })),
        done(ui.bodyEl.animate([{ opacity: 1, transform: "scale(1)" }, { opacity: 0, transform: "scale(1.06)" }], { duration: 600, easing: "ease-in", fill: "forwards" }))
      ]).then(function () { ui.root.remove(); document.body.classList.remove("rg-lock", "promo-open"); });
    }

    // start state: the rank you have now
    setColors(ui.stage, pal[FROM]);
    var start = STATE(FROM), target = STATE(TO);
    if (FROM === 0) {                                    // blank hexagon outline; the real hexagon waits behind a cut
      start.hx = { o: 1 }; start.m = target.m;
      ui.outline.style.opacity = 1;
      ui.outline.style.transform = "scale(" + KSCALE[TO] + ")";   // the blank hexagon is as big as the one that will fill it
      ui.rig.style.clipPath = "inset(100% 0 0 0)";
    }
    put(parts, start);

    return (async function () {
      // 1. blur in, show where you are
      await Promise.all([
        done(ui.scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 900, easing: "cubic-bezier(.4,0,.2,1)", fill: "both" })),
        done(ui.bodyEl.animate([{ opacity: 0, transform: "translateY(18px) scale(.96)" }, { opacity: 1, transform: "none" }],
          { duration: 900, delay: 150, easing: "cubic-bezier(.2,.8,.2,1)", fill: "both" }))
      ]);
      await sleep(650);

      // 2. anticipation: it starts to tremble, light gathers
      gather(ui.fx, S, 22, 1500);
      shockwave(ui.rings[0], 900, false);
      var lastT = await vibrate(ui.shake, ui.glow, 1700, S);
      await done(ui.shake.animate([{ transform: lastT }, { transform: "scale(.92)" }], { duration: 260, easing: "ease-in-out", fill: "forwards" }));

      // 3. the change
      var big = TO >= 4, gold = TO === 5;
      var punch = ui.punch.animate([
        { transform: "scale(1)" }, { transform: "scale(1.16)", offset: 0.28 }, { transform: "scale(.98)", offset: 0.6 }, { transform: "scale(1)" }
      ], { duration: 1300, easing: "ease-in-out" });
      ui.shake.animate([{ transform: "scale(.92)" }, { transform: "scale(1.1)", offset: 0.25 }, { transform: "scale(1)" }], { duration: 1200, easing: "cubic-bezier(.3,.8,.3,1)", fill: "forwards" });

      if (FROM > 0) {
        flash(ui.flash, big ? 1 : 0.8);
        shockwave(ui.rings[0], 0, big); shockwave(ui.rings[1], 170, big);
        burst(ui.fx, S, big ? 46 : 32, gold);
        done(ui.glow.animate([{ opacity: 0.9 }, { opacity: 0.35 }], { duration: 1400, fill: "forwards", easing: "ease-out" }));
        setTimeout(swapIn, 500);                          // under the blur
        await Promise.all([morph(parts, start, target), fadeColors(ui.stage, pal[FROM], pal[TO], 1500, 80), nameSwap(ui, 420)]);
      } else {
        // unranked: the blank polygon fills up from the bottom with light
        setColors(ui.stage, pal[0]);
        var k = KSCALE[TO], top = 50 + (4.7 - 50) * k, bot = 50 + (95.3 - 50) * k, FILL = 2000;
        ui.bandclip.style.transform = "scale(" + k + ")";
        var bandH = S * 0.24, y0 = S * 0.953 - bandH / 2, y1 = S * 0.047 - bandH / 2;
        var ease = "cubic-bezier(.45,.05,.3,1)";
        var fill = ui.rig.animate([{ clipPath: "inset(" + (bot + 1) + "% 0 0 0)" }, { clipPath: "inset(" + (top - 1) + "% 0 0 0)" }], { duration: FILL, easing: ease, fill: "forwards" });
        ui.bandclip.animate([{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }], { duration: FILL, fill: "forwards" });
        ui.band.animate([{ transform: "translateY(" + y0 + "px)" }, { transform: "translateY(" + y1 + "px)" }], { duration: FILL, easing: ease, fill: "forwards" });
        ui.glow.animate([{ opacity: 0.9 }, { opacity: 0.5 }], { duration: FILL, fill: "forwards", easing: "ease-out" });
        if (SMOOTH_COLORS) fadeColors(ui.stage, pal[0], pal[TO], FILL, 0);
        await done(fill);
        ui.rig.style.clipPath = "none"; fill.cancel();
        done(ui.outline.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 500, fill: "forwards" }));
        flash(ui.flash, 0.75); if (!SMOOTH_COLORS) fadeColors(ui.stage, pal[0], pal[TO], 0, 0); shockwave(ui.rings[0], 0, big); shockwave(ui.rings[1], 170, big);
        burst(ui.fx, S, big ? 46 : 30, gold);
        setTimeout(swapIn, 500);
        await Promise.all([morph(parts, start, target), nameSwap(ui, 200)]);
      }
      await done(punch);

      // 4. enjoy it, then leave
      tapReady = true;
      ui.tap.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700, delay: 500, fill: "forwards" });
      await Promise.race([sleep(4200), tapped]);
      await close();
      try { localStorage.setItem(key, "1"); } catch (e) {}
      settleCard();
    })().catch(function (err) {
      if (window.console) console.error("promotion animation:", err);
      try { swapIn(); fillBars(card.querySelector("#eloSwap"), false); } catch (e) {}
      try { ui.root.remove(); document.body.classList.remove("rg-lock", "promo-open"); } catch (e) {}
    });
  }
  function nameSwap(ui, delay) {                          // the old name drifts up and blurs away, the new one rises into place
    var a = ui.oldName.animate([{ opacity: 1, transform: "none", filter: "blur(0)" }, { opacity: 0, transform: "translateY(-16px)", filter: "blur(8px)" }],
      { duration: 700, delay: delay, easing: "ease-in", fill: "forwards" });
    var b = ui.newName.animate([{ opacity: 0, transform: "translateY(18px) scale(.94)", filter: "blur(8px)" }, { opacity: 1, transform: "none", filter: "blur(0)" }],
      { duration: 1000, delay: delay + 350, easing: "cubic-bezier(.2,.9,.3,1)", fill: "forwards" });
    return Promise.all([done(a), done(b)]);
  }

  /* ---------------------------------------------------------------- when to start */
  var started = false;
  function begin() { if (started) return; started = true; play(); }

  // keep the rating card in view while its bar fills and the rank changes
  setTimeout(function () { try { card.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (e) {} }, CARD_IN + 50);

  if (FROM > 0) {
    // result.js says when the bar has reached the top of the tier; a short beat, then the promotion
    document.addEventListener("rs-bar-full", function () {
      var bar = card.querySelector(".rs-eprog .rs-bar");
      if (bar) bar.animate([{ filter: "brightness(1)" }, { filter: "brightness(1.7)" }, { filter: "brightness(1)" }], { duration: 700, easing: "ease-in-out" });
      setTimeout(begin, 1000);                        // 1 s after the bar reaches the top of the tier
    });
    setTimeout(begin, CARD_IN + 7500);                    // safety net if the event never comes
  } else {
    // placement: the last dot lights up, then the blank hexagon fills
    setTimeout(function () {
      document.querySelectorAll(".pl-last").forEach(function (d) { d.classList.add("on"); });
      var t = document.getElementById("placeText"); if (t) t.textContent = "5/5 rated duels to get ranked.";
      setTimeout(begin, 1100);
    }, CARD_IN + 600);
  }
})();

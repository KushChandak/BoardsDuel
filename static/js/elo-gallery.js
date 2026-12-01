/* Elo rank gallery (profile.html).
   Clicking one of the three skill badges opens every Elo tier as a row of hexagons: the player's
   own tier starts in front at full size, the others are smaller the further they are, and as one is
   brought to the front it grows while the previous one shrinks. The row stops at Aspirant and at
   Master (it does not wrap). Tiers above the player's own are darkened and padlocked. Dragging
   scrolls the row. The subject name at the top is the only thing that changes between the badges.
   Ignores prefers-reduced-motion on purpose.
   The tier list and each subject's rating card come from #rgData (built in build_profile, app.py).
   This script only renders: it never sends anything to the server. */
(function () {
  "use strict";

  var root = document.getElementById("rankGallery");
  var dataEl = document.getElementById("rgData");
  if (!root || !dataEl) return;

  var data;
  try { data = JSON.parse(dataEl.textContent || "{}"); } catch (e) { return; }
  var ladder = data.ladder || [];
  var subjects = data.subjects || [];
  if (!ladder.length || !subjects.length) return;

  var ring = document.getElementById("rgRing");
  var stage = document.getElementById("rgStage");
  var subjectEl = document.getElementById("rgSubject");
  var readout = document.getElementById("rgReadout");
  var tierEl = document.getElementById("rgTier");
  var noteEl = document.getElementById("rgNote");
  var closeBtn = root.querySelector(".rg-close");
  var badges = Array.prototype.slice.call(document.querySelectorAll(".elo-badge[data-rank-subject]"));
  if (!ring || !stage || !badges.length) return;

  // A position:fixed box is measured from the nearest ancestor that has a transform, filter or
  // animation (the profile cards have them), which pushed the gallery off-centre. Hanging it
  // straight off <body> makes it always cover the viewport.
  if (root.parentNode !== document.body) document.body.appendChild(root);

  // The progress bar that replaces the wording under the tier name (built in buildBar).
  var bar = document.createElement("div");
  bar.className = "rg-bar";
  bar.setAttribute("aria-hidden", "true");
  readout.insertBefore(bar, noteEl);
  noteEl.classList.add("rg-sr");           // the sentence stays for screen readers only
  var segs = [];
  var START_RATING = 600;                  // where every player starts (the first bar segment begins here)
  var thr = document.createElement("div"); // the rating a tier opens at, shown under its name
  thr.className = "rg-thr";
  readout.insertBefore(thr, bar);

  var N = ladder.length;
  var bySubject = {};
  subjects.forEach(function (s) { bySubject[s.subject] = s; });

  var pos = 0;              // fractional position in the ring (the front item is at the nearest integer)
  var raf = 0;
  var dragging = false, moved = 0, startX = 0, startPos = 0, lastX = 0, lastT = 0, vel = 0;
  var card = null;          // the open subject's rating card
  var lastFocus = null;
  var items = [];           // {el, tier, index}
  var stepCache = 0, lastIdx = -1, pending = false;

  function mod(i, n) { return ((i % n) + n) % n; }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function stepPx() {                      // horizontal distance between the front icon and its neighbour (measured once, not every frame)
    if (!stepCache) {
      var w = items.length ? items[0].el.offsetWidth : 0;
      if (!w) return 220 * 0.86;           // not laid out yet: do not cache the fallback
      stepCache = w * 0.86;
    }
    return stepCache;
  }
  function band(p) {                       // rubber band past either end of the ladder while dragging
    if (p < 0) return p * 0.3;
    if (p > N - 1) return N - 1 + (p - (N - 1)) * 0.3;
    return p;
  }

  /* ---------- build the ring ---------- */
  ladder.forEach(function (t, i) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "rg-item el-" + t.tier;
    b.dataset.tier = String(t.tier);
    b.innerHTML =
      '<svg class="el-icon rg-icon" viewBox="0 0 64 64" aria-hidden="true"><use href="#el-' + t.tier + '"/></svg>' +
      '<span class="rg-padlock" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="4" y="10" width="16" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg></span>';
    // a real mouse/touch pick is handled on pointerup (the stage captures the pointer); this is the
    // keyboard path (Enter / Space on a focused icon).
    b.addEventListener("click", function (e) {
      if (e.detail > 0) return;
      animateTo(i);
    });
    ring.appendChild(b);
    items.push({ el: b, tier: t.tier, index: i });
  });

  /* ---------- drawing ---------- */
  function render() {
    var step = stepPx();
    items.forEach(function (it) {
      var d = it.index - pos;              // no wrap-around: Aspirant is the left end, Master the right end
      var ad = Math.abs(d);
      var x = d * step;
      // 1 at the front, ~0.55 for the neighbours, ~0.43 two away. Never above 1, so the SVG stays sharp.
      var sc = 1 - 0.45 * Math.min(ad, 1) - 0.12 * clamp(ad - 1, 0, 1);
      var el = it.el, front = ad < 0.5;
      el.style.transform = "translate(-50%,-50%) translateX(" + x.toFixed(1) + "px) scale(" + sc.toFixed(3) + ")";
      el.style.opacity = clamp(1 - 0.12 * Math.max(0, ad - 1), 0, 1).toFixed(3);
      // the rest only when it changes, so a frame does not trigger needless style work
      var z = String(1000 - Math.round(ad * 100));
      if (it.z !== z) { it.z = z; el.style.zIndex = z; }
      if (it.front !== front) {
        it.front = front;
        el.classList.toggle("rg-front", front);
        if (front) el.setAttribute("aria-current", "true"); else el.removeAttribute("aria-current");
      }
      var pe = ad > 3.2 ? "none" : "";
      if (it.pe !== pe) { it.pe = pe; el.style.pointerEvents = pe; }
    });
    var idx = clamp(Math.round(pos), 0, N - 1);
    if (idx !== lastIdx) { lastIdx = idx; readoutFor(idx); }      // name, bar highlight and note only change when the front tier does
  }
  function scheduleRender() {              // many pointer events can arrive per frame: draw once per frame
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () { pending = false; render(); });
  }

  /* ---------- progress bar: five tier segments, a marker where the player is ---------- */
  function buildBar() {
    var html = "";
    segs = [];
    if (!card.ranked) {                    // not ranked yet: one dot per rated duel needed
      var total = card.games + card.to_go;
      html = '<div class="rg-dots">';
      for (var d = 0; d < total; d++) html += '<span class="' + (d < card.games ? "on" : "") + '"></span>';
      bar.innerHTML = html + "</div>";
      return;
    }
    var lows = ladder.map(function (t) { return t.low; });
    var shownLow = [START_RATING].concat(lows.slice(1));                 // same ranges as the results page
    var ends = lows.slice(1).concat([lows[N - 1] + 200]);
    var mine = indexOfTier(card.tier), minePct = 0;
    html = '<div class="rg-segs">';
    for (var i = 0; i < N; i++) {
      var pct = clamp((card.rating - shownLow[i]) / (ends[i] - shownLow[i]), 0, 1) * 100;
      if (i === mine) minePct = pct;
      html += '<span class="rg-seg el-' + ladder[i].tier + '"><i style="width:' + pct.toFixed(1) + '%"></i></span>';
    }
    html += '<span class="rg-pin el-' + card.tier + '" style="left:' + ((mine * 100 + minePct) / N).toFixed(2) + '%">' +
            '<svg class="el-icon" viewBox="0 0 64 64"><use href="#el-' + card.tier + '"/></svg></span></div>';
    bar.innerHTML = html;
    segs = Array.prototype.slice.call(bar.querySelectorAll(".rg-seg"));
  }

  function readoutFor(index) {
    var t = ladder[index];
    var ranked = !!(card && card.ranked);
    var mine = card ? (ranked ? card.tier : 1) : 1;
    var note;

    readout.className = "rg-readout el-" + t.tier;
    for (var s = 0; s < segs.length; s++) segs[s].classList.toggle("view", s === index);   // the tier in front
    if (tierEl.textContent !== t.name) tierEl.textContent = t.name;
    thr.textContent = t.tier === 1 ? "Starts at " + START_RATING + " rating" : "Opens at " + t.low + " rating";

    if (!ranked) {
      note = t.tier === 1
        ? "Unranked. Finish <b>" + card.to_go + "</b> more rated " + (card.to_go === 1 ? "duel" : "duels") + " to reveal your tier."
        : "Locked. Reach <b>" + t.low + "</b> rating.";
    } else if (t.tier < mine) {
      note = "Passed. This tier opens at <b>" + t.low + "</b> rating.";
    } else if (t.tier === mine) {
      var next = ladder[index + 1];
      note = "Your tier, at <b>" + card.rating + "</b> rating.";
      note += next
        ? " <b>" + Math.max(0, next.low - card.rating) + "</b> more to " + next.name + "."
        : " You are at the top of the ladder.";
    } else {
      note = "Locked. Reach <b>" + t.low + "</b> rating, <b>" + Math.max(0, t.low - card.rating) + "</b> to go.";
    }
    if (noteEl.innerHTML !== note) noteEl.innerHTML = note;
  }

  function updateLocks() {
    var mine = card.ranked ? card.tier : 1;
    items.forEach(function (it) {
      var locked = it.tier > mine;
      it.el.classList.toggle("rg-locked", locked);
      it.el.setAttribute("aria-label", ladder[it.index].name + (locked ? ", locked" : "") +
        ", opens at " + ladder[it.index].low + " rating");
    });
  }

  /* ---------- movement ---------- */
  function cancel() {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
  }

  function animateTo(target) {
    cancel();
    target = clamp(target, 0, N - 1);
    var from = pos, start = 0;
    function tick(now) {
      if (!start) start = now;
      var k = Math.min(1, (now - start) / 360);
      var e = 1 - Math.pow(1 - k, 3);
      pos = from + (target - from) * e;
      render();
      if (k < 1) { raf = requestAnimationFrame(tick); }
      else { pos = target; render(); raf = 0; }
    }
    raf = requestAnimationFrame(tick);
  }

  function indexOfTier(tier) {
    for (var i = 0; i < ladder.length; i++) if (ladder[i].tier === tier) return i;
    return 0;
  }

  /* ---------- open / close ---------- */
  function open(subject) {
    var c = bySubject[subject];
    if (!c) return;
    cancel();
    card = c;
    lastFocus = document.activeElement;
    subjectEl.textContent = c.subject.charAt(0).toUpperCase() + c.subject.slice(1);

    stepCache = 0; lastIdx = -1;
    pos = indexOfTier(c.ranked ? c.tier : 1);
    updateLocks();
    buildBar();

    root.hidden = false;
    document.body.classList.add("rg-lock");
    requestAnimationFrame(function () {
      root.classList.add("open");
      render();
      if (closeBtn) {
        try { closeBtn.focus({ preventScroll: true }); } catch (err) { closeBtn.focus(); }
      }
    });
  }

  function close() {
    root.classList.remove("open");
    document.body.classList.remove("rg-lock");
    cancel();
    setTimeout(function () {
      if (!root.classList.contains("open")) root.hidden = true;
    }, 260);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  badges.forEach(function (b) {
    b.addEventListener("click", function () { open(b.dataset.rankSubject); });
  });

  Array.prototype.forEach.call(root.querySelectorAll("[data-rg-close]"), function (el) {
    el.addEventListener("click", close);
  });
  if (closeBtn) closeBtn.addEventListener("click", close);

  document.addEventListener("keydown", function (e) {
    if (root.hidden) return;
    if (e.key === "Escape") { e.preventDefault(); close(); return; }
    if (e.key === "Tab") {
      var f = root.querySelectorAll("button:not([disabled]), [tabindex]:not([tabindex='-1'])");
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault(); first.focus();
      }
      return;
    }
    if (e.key === "ArrowLeft") { e.preventDefault(); animateTo(Math.round(pos) - 1); }
    else if (e.key === "ArrowRight") { e.preventDefault(); animateTo(Math.round(pos) + 1); }
    else if (e.key === "Home") { e.preventDefault(); animateTo(0); }
    else if (e.key === "End") { e.preventDefault(); animateTo(N - 1); }
  });

  /* ---------- drag to spin ---------- */
  stage.addEventListener("pointerdown", function (e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    dragging = true; moved = 0; vel = 0;
    startX = lastX = e.clientX;
    startPos = pos;
    lastT = e.timeStamp;
    stage.classList.add("dragging");
    cancel();
    try { stage.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
  });

  stage.addEventListener("pointermove", function (e) {
    if (!dragging) return;
    var step = stepPx();
    var dx = e.clientX - lastX;
    var dt = Math.max(1, e.timeStamp - lastT);
    moved += Math.abs(dx);
    vel = -dx / step / dt;                       // ring positions per millisecond
    lastX = e.clientX; lastT = e.timeStamp;
    pos = band(startPos - (e.clientX - startX) / step);
    scheduleRender();
  });

  function endDrag(e) {
    if (!dragging) return;
    dragging = false;
    stage.classList.remove("dragging");
    try { stage.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }

    if (moved <= 6) {                            // a tap, not a drag: bring that icon to the front
      var hit = document.elementFromPoint(e.clientX, e.clientY);
      var itemEl = hit && hit.closest ? hit.closest(".rg-item") : null;
      if (itemEl) {
        for (var i = 0; i < items.length; i++) {
          if (items[i].el === itemEl) { animateTo(i); return; }
        }
      }
    }
    var extra = vel * 160;                       // a little momentum, capped so a flick cannot skip the whole ladder
    extra = Math.max(-2, Math.min(2, extra));
    animateTo(Math.round(clamp(pos, 0, N - 1) + extra));   // then snap to the nearest icon (stops at both ends)
  }
  stage.addEventListener("pointerup", endDrag);
  stage.addEventListener("pointercancel", endDrag);

  window.addEventListener("resize", function () {
    stepCache = 0;
    if (!root.hidden) render();
  });
})();

/* Elo rank gallery (profile.html).
   Clicking one of the three skill badges opens every Elo tier as a ring of hexagons: the player's
   own tier starts in front, the tiers above it are tinted but still readable (so the climb is
   visible), and dragging spins the ring. The subject name at the top is the only thing that changes
   between the three badges.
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

  var N = ladder.length;
  var bySubject = {};
  subjects.forEach(function (s) { bySubject[s.subject] = s; });

  var pos = 0;              // fractional position in the ring (the front item is at the nearest integer)
  var raf = 0;
  var dragging = false, moved = 0, startX = 0, startPos = 0, lastX = 0, lastT = 0, vel = 0;
  var card = null;          // the open subject's rating card
  var lastFocus = null;
  var items = [];           // {el, tier, index}
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function mod(i, n) { return ((i % n) + n) % n; }
  function wrap(d) {                       // shortest signed distance on the ring, in [-N/2, N/2]
    d = mod(d, N);
    return d > N / 2 ? d - N : d;
  }
  function stepPx() {                      // horizontal distance between two icons
    var w = stage.clientWidth || 600;
    return Math.max(110, Math.min(230, w * 0.28));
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
      var d = wrap(it.index - pos);
      var ad = Math.abs(d);
      var far = Math.min(ad, 2.2);
      var x = d * step;
      var z = -far * step * 0.55;
      var ry = -d * 18;
      var sc = 1 - far * 0.13;
      var op = 1 - far * 0.22;
      var el = it.el;
      el.style.transform = "translate(-50%,-50%) translateX(" + x.toFixed(1) + "px) translateZ(" +
        z.toFixed(1) + "px) rotateY(" + ry.toFixed(1) + "deg) scale(" + sc.toFixed(3) + ")";
      el.style.opacity = Math.max(0, op).toFixed(3);
      el.style.zIndex = String(1000 - Math.round(ad * 100));
      el.classList.toggle("rg-front", ad < 0.5);
      if (ad < 0.5) el.setAttribute("aria-current", "true");
      else el.removeAttribute("aria-current");
      el.style.pointerEvents = ad > 2.4 ? "none" : "";
    });
    readoutFor(Math.round(pos));
  }

  function readoutFor(index) {
    var t = ladder[mod(index, N)];
    var ranked = !!(card && card.ranked);
    var mine = card ? (ranked ? card.tier : 1) : 1;
    var note;

    readout.className = "rg-readout el-" + t.tier;
    if (tierEl.textContent !== t.name) tierEl.textContent = t.name;

    if (!ranked) {
      note = t.tier === 1
        ? "Unranked. Finish <b>" + card.to_go + "</b> more rated " + (card.to_go === 1 ? "duel" : "duels") + " to reveal your tier."
        : "Locked. Reach <b>" + t.low + "</b> rating.";
    } else if (t.tier < mine) {
      note = "Passed. This tier opens at <b>" + t.low + "</b> rating.";
    } else if (t.tier === mine) {
      var next = ladder[mod(index, N) + 1];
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
    if (reduce) { pos = target; render(); return; }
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

    pos = indexOfTier(c.ranked ? c.tier : 1);
    updateLocks();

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
    pos = startPos - (e.clientX - startX) / step;
    render();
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
    animateTo(Math.round(pos + extra));          // then snap to the nearest icon
  }
  stage.addEventListener("pointerup", endDrag);
  stage.addEventListener("pointercancel", endDrag);

  window.addEventListener("resize", function () {
    if (!root.hidden) render();
  });
})();

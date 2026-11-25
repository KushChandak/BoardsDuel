// vs-intro.js  ->  static/js/vs-intro.js
// Cinematic V/S intro. It is tied to the SERVER's countdown: duel.js tells us how many seconds are
// left before question 1, so both players see the same frame at the same moment, and a page reload
// in the middle of the intro jumps to the right point instead of restarting.
//
//   countdown (COUNTDOWN_SECONDS in app.py = 8)
//   |------ intro: 5s ------|--- 3 · 2 · 1 · Go! (the old countdown) ---|
// Keep the countdown at least INTRO + TAIL (8) or the film is skipped (see start()).
(function () {
  "use strict";

  var INTRO = 5.0;          // length of the film, in seconds
  var TAIL = 3;             // seconds left on the server countdown when the film must be over
  var started = false;      // play once per page load
  var tl = null;
  var el = null;

  function $(id) { return document.getElementById(id); }
  function sfx(kind) { if (typeof window.playSound === "function") window.playSound(kind); }

  function finish() {
    if (tl) { tl.kill(); tl = null; }
    if (el) el.hidden = true;
  }

  function build(reduced) {
    var stage = el.querySelector(".vs-stage");
    var halfL = el.querySelector(".vs-half.l"), halfR = el.querySelector(".vs-half.r");
    var streaks = el.querySelector(".vs-streaks");
    var V = el.querySelector(".vs-v"), S = el.querySelector(".vs-s");
    var nameL = el.querySelector(".vs-name.l"), nameR = el.querySelector(".vs-name.r");
    var flash = el.querySelector(".vs-flash");

    var t = gsap.timeline({ paused: true, onComplete: finish });

    if (reduced) {
      // calm version: no flying or shaking, just fades
      t.from(el, { opacity: 0, duration: 0.4 })
       .from([V, S, nameL, nameR], { opacity: 0, duration: 0.5 }, 0.3)
       .to(el, { opacity: 0, duration: 0.5 }, INTRO - 0.5);
      return t;
    }

    // 0.0  overlay in, diagonal halves slide in from the sides
    t.from(el, { opacity: 0, duration: 0.25, ease: "power1.out" }, 0)
     .from(halfL, { xPercent: -100, duration: 0.55, ease: "power3.out" }, 0)
     .from(halfR, { xPercent: 100, duration: 0.55, ease: "power3.out" }, 0)
     .fromTo(streaks, { x: 0 }, { x: -240, duration: INTRO, ease: "none" }, 0);

    // 0.3  V flies in from the bottom-left, S from the top-right (S a hair later), speeding up
    //      toward the impact. They are stretched and blurred on the way, like motion blur.
    t.fromTo(V,
        { x: "-70vw", y: "70vh", rotation: -18, scale: 1.7, skewX: -30, filter: "blur(10px)", opacity: 0 },
        { x: 0, y: 0, rotation: 0, scale: 1, skewX: -8, filter: "blur(0px)", opacity: 1, duration: 0.55, ease: "power3.in" }, 0.3)
     .fromTo(S,
        { x: "70vw", y: "-70vh", rotation: 18, scale: 1.7, skewX: -30, filter: "blur(10px)", opacity: 0 },
        { x: 0, y: 0, rotation: 0, scale: 1, skewX: -8, filter: "blur(0px)", opacity: 1, duration: 0.55, ease: "power3.in" }, 0.38);

    // 0.93 IMPACT: whoosh before, hit now. flash, screen shake, scale punch
    t.call(function () { sfx("whoosh"); }, null, 0.28)
     .call(function () { sfx("hit"); }, null, 0.93)
     .to(flash, { opacity: 0.85, duration: 0.05, ease: "none" }, 0.93)
     .to(flash, { opacity: 0, duration: 0.3, ease: "power2.out" }, 0.98)
     .fromTo([V, S], { scale: 1.28 }, { scale: 1, duration: 0.6, ease: "elastic.out(1, 0.45)" }, 0.93);

    // screen shake: its own little timeline, dropped in at the moment of impact
    var shake = gsap.timeline();
    shake.to(stage, { x: -14, y: 8, duration: 0.04 })
         .to(stage, { x: 12, y: -9, duration: 0.05 })
         .to(stage, { x: -8, y: 5, duration: 0.05 })
         .to(stage, { x: 4, y: -2, duration: 0.05 })
         .to(stage, { x: 0, y: 0, duration: 0.06 });
    t.add(shake, 0.93);

    // 1.1  names slide in from the screen edges
    t.from(nameL, { x: "-100vw", opacity: 0, duration: 0.6, ease: "power4.out" }, 1.1)
     .from(nameR, { x: "100vw", opacity: 0, duration: 0.6, ease: "power4.out" }, 1.2);

    // 1.7 - 4.3  hold: letters breathe, halves drift a little so it never feels frozen
    t.to([V, S], { scale: 1.04, duration: 1.2, ease: "sine.inOut", yoyo: true, repeat: 1 }, 1.7)
     .to(halfL, { x: "-1.5vw", duration: 2.6, ease: "sine.inOut" }, 1.7)
     .to(halfR, { x: "1.5vw", duration: 2.6, ease: "sine.inOut" }, 1.7);

    // 4.3 - 5.0  exit: names leave, letters rush toward the camera, everything fades
    t.to(nameL, { x: "-30vw", opacity: 0, duration: 0.45, ease: "power3.in" }, 4.3)
     .to(nameR, { x: "30vw", opacity: 0, duration: 0.45, ease: "power3.in" }, 4.3)
     .to([V, S], { scale: 2.2, opacity: 0, filter: "blur(12px)", duration: 0.5, ease: "power3.in" }, 4.35)
     .to(el, { opacity: 0, duration: 0.35, ease: "power1.in" }, INTRO - 0.35);

    return t;
  }

  // secondsToStart: server countdown left (from state.seconds_to_start)
  function start(secondsToStart, myName, oppName) {
    if (started) return;
    started = true;
    el = $("vsIntro");
    if (!el || typeof gsap === "undefined") return;       // no overlay / no GSAP: old countdown just runs

    // The film must END when the server countdown hits TAIL seconds. Time available from now:
    var available = secondsToStart - TAIL;
    if (available < 1.5) {                                // too late to show anything useful
      if (window.console) console.warn("V/S intro skipped: only " + secondsToStart.toFixed(1) +
        "s of countdown. Set COUNTDOWN_SECONDS = 8 in app.py and restart the server.");
      return;
    }

    $("vsMe").textContent = myName;
    $("vsOpp").textContent = oppName;
    var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    el.hidden = false;
    tl = build(reduced);
    if (available >= INTRO) {
      tl.delay(available - INTRO);                        // early: wait, so everyone ends together
    } else {
      tl.timeScale(INTRO / available);                    // late (e.g. the host's page loaded after the
    }                                                     // guest's): play ALL beats, just faster
    tl.play();
  }

  // called 5x a second with the exact seconds left on the server countdown. Safety net: if the
  // film is still up when the countdown reaches TAIL (slow device, background tab), cut it off.
  function tick(secondsLeft) {
    if (tl && secondsLeft < TAIL - 0.15) finish();
  }

  window.VSIntro = { start: start, end: finish, tick: tick };
})();
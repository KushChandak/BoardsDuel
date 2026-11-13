// Daily challenge: the pull-down "window shade" on the home page.
// The server picks the question, decides if the answer is right and pays the XP.
// This file only draws the shade, shows the question, and sends the player's answer.
(function () {
  var shade = document.getElementById("dailyShade");
  if (!shade) return;

  var $ = function (id) { return document.getElementById(id); };
  var tab = $("dailyTab");
  var tabText = $("dailyTabText");
  var panel = $("dailyPanel");
  var home = $("homeContent");
  var title = $("dailyTitle");
  var img = $("dailyImg");
  var submitBtn = $("dailySubmit");
  var feedback = $("dailyFeedback");
  var buttons = Array.prototype.slice.call(panel.querySelectorAll(".opt"));
  var XP = Number(shade.dataset.xp) || 50;

  var state = null;          // the last answer of /api/daily
  var chosen = null;         // the option picked but not submitted yet
  var submitting = false;
  var loading = false;
  var secondsAtSync = 0;     // seconds until the next challenge, as the server said, at syncAt
  var syncAt = 0;
  var lastReload = 0;

  var progress = 0;          // 0 = only the bar shows, 1 = fully pulled out
  var isOpen = false;

  // ---------------------------------------------------------------- placing the bar
  // The bar starts just under the navigation bar, wherever that is on screen.
  function place() {
    var nav = document.querySelector(".topbar");
    var top = nav ? Math.max(0, nav.getBoundingClientRect().bottom) : 0;
    shade.style.setProperty("--daily-top", top + "px");
  }
  place();
  window.addEventListener("scroll", place, { passive: true });
  window.addEventListener("resize", place);

  // ---------------------------------------------------------------- opening and closing
  function setProgress(p) {
    progress = Math.min(1, Math.max(0, p));
    shade.style.setProperty("--p", String(progress));
  }

  function setOpen(open) {
    isOpen = open;
    setProgress(open ? 1 : 0);
    tab.setAttribute("aria-expanded", open ? "true" : "false");
    panel.inert = !open;                    // the closed panel can't be tabbed into
    if (home) home.inert = open;            // and the home page can't be while the shade covers it
    document.body.classList.toggle("daily-open", open);
    if (open) {
      if (!state) loadDaily();
      title.focus({ preventScroll: true });
    } else {
      tab.focus({ preventScroll: true });
    }
  }

  // click or tap (and Enter / Space on the keyboard) opens or closes it
  var justDragged = false;
  tab.addEventListener("click", function () {
    if (justDragged) { justDragged = false; return; }
    setOpen(!isOpen);
  });
  $("dailyBack").addEventListener("click", function () { setOpen(false); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && isOpen) setOpen(false);
  });

  // pulling the bar like a window shade (mouse or finger)
  var dragging = false, moved = false, startY = 0, startP = 0, travel = 1, lastY = 0, lastT = 0, vy = 0;

  tab.addEventListener("pointerdown", function (e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    dragging = true;
    moved = false;
    startY = lastY = e.clientY;
    lastT = e.timeStamp;
    vy = 0;
    startP = progress;
    travel = Math.max(1, shade.offsetHeight - tab.offsetHeight);   // how far the bar can travel (down)
    try { tab.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  });

  tab.addEventListener("pointermove", function (e) {
    if (!dragging) return;
    var dy = e.clientY - startY;
    if (!moved) {
      if (Math.abs(dy) < 6) return;         // a tiny wobble is still a click
      moved = true;
      shade.classList.add("dragging");      // follow the finger with no delay
      panel.inert = false;                  // show the content while it is being pulled
    }
    var dt = Math.max(1, e.timeStamp - lastT);
    vy = (e.clientY - lastY) / dt;          // px per ms, for flicks
    lastY = e.clientY;
    lastT = e.timeStamp;
    setProgress(startP + dy / travel);
  });

  function endDrag(e, cancelled) {
    if (!dragging) return;
    dragging = false;
    shade.classList.remove("dragging");
    if (!moved) return;                     // it was a click: the click handler does the work
    justDragged = true;
    setTimeout(function () { justDragged = false; }, 0);
    var open;
    if (cancelled) open = isOpen;
    else if (Math.abs(vy) > 0.5) open = vy > 0;                     // a quick flick down opens, up closes
    else open = startP < 0.5 ? progress > 0.35 : progress > 0.65;   // otherwise how far it went
    if (open === isOpen) { setProgress(open ? 1 : 0); panel.inert = !open; }   // springs back
    else setOpen(open);
  }
  tab.addEventListener("pointerup", function (e) { endDrag(e, false); });
  tab.addEventListener("pointercancel", function (e) { endDrag(e, true); });

  // ---------------------------------------------------------------- loading the challenge
  function showMessage(text) {
    var box = $("dailyMsg");
    box.textContent = text;
    box.hidden = !text;
  }

  function loadDaily() {
    if (loading) return Promise.resolve();
    loading = true;
    if (!state) showMessage("Loading today's challenge...");
    return fetch("/api/daily", { cache: "no-store" })
      .then(function (r) {
        if (r.status === 401) { window.location.href = "/login"; throw new Error("not logged in"); }
        if (!r.ok) throw new Error("bad status");
        return r.json();
      })
      .then(function (d) {
        state = d;
        chosen = null;
        secondsAtSync = d.seconds_left || 0;
        syncAt = performance.now();
        lastReload = Date.now();
        render();
      })
      .catch(function () {
        if (!state) showMessage("Couldn't load today's challenge. Close this and pull it out again to retry.");
      })
      .then(function () { loading = false; });
  }

  // ---------------------------------------------------------------- drawing the question
  function render() {
    if (!state) return;
    if (!state.available) {
      $("dailyGame").hidden = true;
      showMessage("There is no challenge today. Check back soon.");
      updateTab();
      return;
    }
    showMessage("");
    $("dailyGame").hidden = false;
    $("dailyXp").textContent = String(state.xp || XP);
    if (img.dataset.src !== state.image) {
      img.dataset.src = state.image;
      img.src = state.image;
    }

    var answered = !!state.answered;
    buttons.forEach(function (b) {
      var c = b.dataset.choice;
      b.disabled = answered || submitting;
      b.classList.toggle("picked", !answered && chosen === c);
      b.classList.toggle("correct", answered && state.correct_option === c);
      b.classList.toggle("wrong", answered && state.choice === c && state.correct_option !== c);
    });
    submitBtn.hidden = answered;
    submitBtn.disabled = answered || submitting || chosen === null;

    if (answered) {
      feedback.className = "feedback " + (state.correct ? "ok" : "bad");
      feedback.textContent = state.correct
        ? "Correct! You earned +" + state.xp_awarded + " XP."
        : "Not this time. The correct answer was " + String(state.correct_option).toUpperCase() + ".";
    } else if (!submitting && feedback.dataset.keep !== "1") {
      feedback.className = "feedback";
      feedback.textContent = "";
    }
    updateTab();
  }

  function updateTab() {
    var done = !!(state && state.answered);
    tab.classList.toggle("done", done);
    tabText.textContent = done ? "Today's daily challenge completed \u2713" : "Daily Challenge +" + XP + "XP";
  }

  buttons.forEach(function (b) {
    b.addEventListener("click", function () {
      if (!state || state.answered || submitting) return;
      chosen = b.dataset.choice;
      feedback.dataset.keep = "";
      render();
    });
  });

  // ---------------------------------------------------------------- sending the answer
  function setFeedback(text, kind) {
    feedback.className = "feedback" + (kind ? " " + kind : "");
    feedback.textContent = text;
    feedback.dataset.keep = text ? "1" : "";
  }

  function updateHome(d) {                  // the "xxx XP . rank #n" line under the page title
    var el = $("homeXp");
    if (el && d.xp_total !== undefined && d.xp_total !== null) {
      el.textContent = d.xp_total + " XP" + (d.rank ? " \u00b7 rank #" + d.rank : "");
    }
  }

  function celebrate() {
    if (window.confetti) window.confetti({ from: "top", count: 240, duration: 4500 });
  }

  function shake() {
    panel.classList.remove("shake");
    void panel.offsetWidth;                 // restart the animation if it is already running
    panel.classList.add("shake");
  }
  panel.addEventListener("animationend", function () { panel.classList.remove("shake"); });

  function submit() {
    if (!state || !state.available || state.answered || submitting || chosen === null) return;
    submitting = true;
    setFeedback("", "");
    render();
    fetch("/api/daily/answer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ day: state.day, choice: chosen })
    })
      .then(function (r) {
        if (r.status === 401) { window.location.href = "/login"; throw new Error("not logged in"); }
        return r.json();
      })
      .then(function (d) {
        submitting = false;
        if (d.result === "expired") {       // the page was open past midnight
          setFeedback("A new challenge has started. Loading it...", "");
          return loadDaily().then(function () { setFeedback("", ""); render(); });
        }
        if (d.result !== "correct" && d.result !== "wrong" && d.result !== "already") {
          setFeedback("Something went wrong. Try again.", "bad");
          render();
          return;
        }
        state.answered = true;
        state.choice = d.choice;
        state.correct = d.correct;
        state.correct_option = d.correct_option;
        state.xp_awarded = d.xp_awarded;
        chosen = null;
        setFeedback("", "");
        render();
        updateHome(d);
        if (d.result === "correct") celebrate();
        else if (d.result === "wrong") shake();
      })
      .catch(function () {
        submitting = false;
        setFeedback("Couldn't send your answer. Try again.", "bad");
        render();
      });
  }
  submitBtn.addEventListener("click", submit);

  // ---------------------------------------------------------------- countdown to the next challenge
  function pad(n) { return String(n).padStart(2, "0"); }

  function tick() {
    var left = Math.max(0, Math.ceil(secondsAtSync - (performance.now() - syncAt) / 1000));
    if (state) {
      $("dailyTimer").textContent = "New challenge in " + pad(Math.floor(left / 3600)) + ":" +
        pad(Math.floor((left % 3600) / 60)) + ":" + pad(left % 60);
    }
    // midnight in India: fetch the new question (not more than once every 5 seconds)
    if (state && left <= 0 && Date.now() - lastReload > 5000) loadDaily();
  }
  setInterval(tick, 1000);

  // ---------------------------------------------------------------- start
  panel.inert = true;
  updateTab();
  loadDaily().then(tick);                   // load early so the first pull is instant

  // a small nudge the first time this tab sees the page, if today's challenge isn't done
  try {
    if (!tab.classList.contains("done") && !sessionStorage.getItem("dailyHint")) {
      sessionStorage.setItem("dailyHint", "1");
      setTimeout(function () {
        shade.classList.add("hint");
        setTimeout(function () { shade.classList.remove("hint"); }, 1200);
      }, 800);
    }
  } catch (err) { /* private mode: no nudge */ }
})();
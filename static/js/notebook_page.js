/* The /practice/notebook page: list, filters, notes, remove, and a practice round.
   All text from the server is put in with textContent (never innerHTML). */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var SUBJECT_NAME = { physics: "Physics", chemistry: "Chemistry", math: "Math" };
  var meta = { master_streak: 3, note_max: 300 };
  var entries = [];                 // what the list shows right now
  var round = null;                 // the running practice round, or null

  function show(name) {
    ["listScreen", "practiceScreen", "summaryScreen"].forEach(function (id) { $(id).hidden = id !== name; });
  }
  function showError(msg) { $("nbError").textContent = msg; $("nbError").hidden = !msg; }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function api(url, body) {
    var opt = body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
    return fetch(url, opt).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { return { status: r.status, data: d }; });
    });
  }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  /* ---------------------------------------------------------------- list */
  function filters() {
    return { status: $("fStatus").value, subject: $("fSubject").value, chapter: $("fChapter").value };
  }

  function load(keepChapter) {
    var f = filters();
    var q = "status=" + encodeURIComponent(f.status);
    if (f.subject) q += "&subject=" + encodeURIComponent(f.subject);
    if (f.chapter && keepChapter) q += "&chapter=" + encodeURIComponent(f.chapter);
    return api("/api/notebook?" + q).then(function (res) {
      $("nbLoading").hidden = true;
      if (res.status !== 200) { showError("Couldn't load your notebook. Reload the page to try again."); return; }
      showError("");
      var d = res.data;
      meta.master_streak = d.master_streak; meta.note_max = d.note_max;
      entries = d.entries;
      fillChapters(d.chapters, f.chapter, keepChapter);
      $("nbCounts").textContent = d.counts.active + " to practice \u00b7 " + d.counts.mastered + " mastered";
      renderList();
      show("listScreen");
    }).catch(function () { $("nbLoading").hidden = true; showError("Connection problem. Reload the page to try again."); });
  }

  function fillChapters(chapters, selected, keep) {
    var sel = $("fChapter");
    while (sel.options.length > 1) sel.remove(1);
    var found = false;
    chapters.forEach(function (c) {
      var o = el("option", null, c.chapter + " (" + c.count + ")");
      o.value = c.chapter;
      if (keep && c.chapter === selected) { o.selected = true; found = true; }
      sel.appendChild(o);
    });
    if (!found) sel.value = "";
  }

  function renderList() {
    var box = $("entries");
    box.textContent = "";
    var usable = entries.filter(function (e) { return !e.locked; });
    var locked = entries.length - usable.length;
    $("practiceBtn").disabled = usable.length === 0;
    $("practiceBtn").textContent = usable.length ? "Practice these (" + usable.length + ")" : "Practice these";
    $("lockedNote").hidden = locked === 0;
    $("lockedNote").textContent = locked + (locked === 1 ? " question is" : " questions are") +
      " in play right now (a run or duel is open), so " + (locked === 1 ? "it is" : "they are") + " left out of practice.";
    var empty = $("emptyMsg");
    empty.hidden = entries.length > 0;
    empty.textContent = filters().status === "mastered" ? "Nothing mastered yet." :
      "Nothing here yet. Tap the bookmark on a question while you play, or from the review after a duel or run.";
    entries.forEach(function (e) { box.appendChild(entryCard(e)); });
  }

  function entryCard(e) {
    var card = el("section", "card nb-entry");
    var head = el("div", "nb-meta");
    head.appendChild(el("span", "grow", (SUBJECT_NAME[e.subject] || e.subject) + " \u00b7 " + e.chapter));
    head.appendChild(el("span", null, "Streak " + e.correct_streak + " / " + meta.master_streak));
    if (e.locked) head.appendChild(el("span", "nb-badge locked", "In play"));
    else if (e.status === "mastered") head.appendChild(el("span", "nb-badge mastered", "Mastered"));
    card.appendChild(head);

    var board = el("div", "board");
    var img = el("img", "nb-img"); img.src = e.image; img.alt = "Saved question"; img.loading = "lazy";
    board.appendChild(img);
    card.appendChild(board);

    var note = el("input", "control nb-note");
    note.type = "text"; note.maxLength = meta.note_max; note.value = e.note || "";
    note.placeholder = "Note to self (e.g. forgot the sign of \u0394H)";
    note.setAttribute("aria-label", "Note");
    note.addEventListener("change", function () {
      api("/api/notebook/" + e.id + "/note", { note: note.value }).then(function (res) {
        if (res.status === 200) { e.note = res.data.note; note.value = res.data.note || ""; }
        else note.title = "Couldn't save the note";
      });
    });
    card.appendChild(note);

    var acts = el("div", "nb-actions");
    if (e.status === "mastered") {
      var re = el("button", "btn ghost", "Practice again later");
      re.type = "button";
      re.addEventListener("click", function () {
        re.disabled = true;
        api("/api/notebook/" + e.id + "/reactivate", {}).then(function () { load(true); });
      });
      acts.appendChild(re);
    }
    var rm = el("button", "btn ghost", "Remove");
    rm.type = "button";
    var armed = 0;
    rm.addEventListener("click", function () {
      if (Date.now() > armed) {                         // first tap: ask again
        armed = Date.now() + 4000; rm.textContent = "Tap again to remove";
        setTimeout(function () { if (Date.now() >= armed) { rm.textContent = "Remove"; } }, 4100);
        return;
      }
      rm.disabled = true;
      api("/api/notebook/toggle", { question_id: e.question_id, saved: false }).then(function (res) {
        if (res.status === 200) load(true);
        else { rm.disabled = false; rm.textContent = "Couldn't remove. Try again."; armed = 0; }
      });
    });
    acts.appendChild(rm);
    card.appendChild(acts);
    return card;
  }

  /* ---------------------------------------------------------------- practice round */
  function startRound() {
    var queue = shuffle(entries.filter(function (e) { return !e.locked; }));
    if (!queue.length) return;
    round = { queue: queue, i: 0, right: 0, mastered: 0, answered: false, choice: null, busy: false };
    show("practiceScreen");
    showQuestion();
  }

  function showQuestion() {
    var e = round.queue[round.i];
    round.answered = false; round.choice = null; round.busy = false;
    $("pNo").textContent = "Question " + (round.i + 1) + " of " + round.queue.length;
    $("pStreak").textContent = "Streak " + e.correct_streak + " / " + meta.master_streak;
    $("pImg").src = e.image;
    $("pFeedback").textContent = ""; $("pFeedback").className = "nb-feedback";
    document.querySelectorAll("#practiceScreen .opt").forEach(function (b) {
      b.disabled = false; b.classList.remove("nb-right", "nb-wrong", "nb-picked");
      b.setAttribute("aria-pressed", "false");
    });
    $("checkBtn").hidden = false; $("checkBtn").disabled = true;
    $("nextBtn").hidden = true;
  }

  function choose(letter) {
    if (!round || round.answered || round.busy) return;
    round.choice = letter;
    document.querySelectorAll("#practiceScreen .opt").forEach(function (b) {
      var on = b.dataset.choice === letter;
      b.classList.toggle("nb-picked", on); b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    $("checkBtn").disabled = false;
  }

  function check() {
    if (!round || round.answered || round.busy || !round.choice) return;
    var e = round.queue[round.i];
    round.busy = true; $("checkBtn").disabled = true;
    api("/api/notebook/" + e.id + "/result", { choice: round.choice }).then(function (res) {
      round.busy = false;
      var fb = $("pFeedback");
      if (res.status === 409 && res.data.result === "locked") {
        fb.textContent = "This question is in play right now, so its answer stays hidden. Skipping it.";
        fb.className = "nb-feedback wrong";
        round.queue.splice(round.i, 1); round.i -= 1;     // leave it out of this round
        round.answered = true; $("checkBtn").hidden = true; $("nextBtn").hidden = false; return;
      }
      if (res.status !== 200) {
        fb.textContent = "Couldn't check that. Try again."; fb.className = "nb-feedback wrong";
        $("checkBtn").disabled = false; return;
      }
      var d = res.data, right = d.result === "correct";
      round.answered = true;
      e.correct_streak = d.streak; e.status = d.status;
      if (right) round.right += 1;
      if (d.just_mastered) round.mastered += 1;
      document.querySelectorAll("#practiceScreen .opt").forEach(function (b) {
        b.disabled = true;
        if (b.dataset.choice === d.correct_option) b.classList.add("nb-right");
        else if (b.dataset.choice === round.choice) b.classList.add("nb-wrong");
      });
      var msg = right ? "Correct. Streak " + d.streak + " / " + d.master_streak + "."
                      : "Wrong. The answer is " + d.correct_option.toUpperCase() + ". Streak back to 0.";
      if (d.just_mastered) msg += " Mastered: it leaves your active list.";
      fb.textContent = msg; fb.className = "nb-feedback " + (right ? "right" : "wrong");
      $("pStreak").textContent = "Streak " + d.streak + " / " + d.master_streak;
      $("checkBtn").hidden = true;
      $("nextBtn").textContent = round.i + 1 >= round.queue.length ? "Finish" : "Next";
      $("nextBtn").hidden = false;
    }).catch(function () {
      round.busy = false; $("checkBtn").disabled = false;
      $("pFeedback").textContent = "Connection problem. Try again."; $("pFeedback").className = "nb-feedback wrong";
    });
  }

  function next() {
    if (!round || !round.answered) return;
    round.i += 1;
    if (round.i >= round.queue.length) return finishRound();
    showQuestion();
  }

  function finishRound() {
    var r = round; round = null;
    var tried = r.queue.length;
    $("sCorrect").textContent = r.right + " / " + tried;
    $("sMastered").textContent = r.mastered ? r.mastered + (r.mastered === 1 ? " question" : " questions") + " mastered this round." : "";
    show("summaryScreen");
  }

  /* ---------------------------------------------------------------- wiring */
  document.addEventListener("DOMContentLoaded", function () {
    $("fStatus").addEventListener("change", function () { load(false); });
    $("fSubject").addEventListener("change", function () { load(false); });
    $("fChapter").addEventListener("change", function () { load(true); });
    $("practiceBtn").addEventListener("click", startRound);
    $("checkBtn").addEventListener("click", check);
    $("nextBtn").addEventListener("click", next);
    $("stopBtn").addEventListener("click", function () { round = null; load(true); });
    $("againBtn").addEventListener("click", function () { load(true).then(startRound); });
    $("toListBtn").addEventListener("click", function () { load(true); });
    document.querySelectorAll("#practiceScreen .opt").forEach(function (b) {
      b.addEventListener("click", function () { choose(b.dataset.choice); });
    });
    document.addEventListener("keydown", function (ev) {
      if (!round || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      var k = ev.key.toLowerCase();
      if ("abcd".indexOf(k) >= 0 && k.length === 1) choose(k);
      else if (ev.key === "Enter") { ev.preventDefault(); if (round.answered) next(); else check(); }
    });
    // coming back with the Back button: show the current notebook, not a stale list
    window.addEventListener("pageshow", function (ev) { if (ev.persisted && !round) load(true); });
    load(false);
  });
})();

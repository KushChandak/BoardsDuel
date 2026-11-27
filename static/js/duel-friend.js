// duel-friend.js -> static/js/duel-friend.js
// "Challenge friends": search ANY player (people you follow show up as quick picks), pick subject / syllabus /
// chapters / question count, send the invite. The chapter picker is the same one solo practice uses
// (chapter-picker.js drives the hidden <select id="chapter" multiple>, exactly like practice.js).
// Server: GET /api/players/search?q=, GET /api/practice/chapters, POST /api/challenge/send (JSON).
(function () {
  "use strict";
  var root = document.getElementById("df");
  if (!root) return;
  var MAXQ = +root.dataset.max || 10;
  var $ = function (id) { return document.getElementById(id); };
  var search = $("dfSearch"), results = $("dfResults"), note = $("dfSearchNote"), picked = $("dfPicked"),
      box = $("dfSearchBox"), select = $("chapter"), countInput = $("dfCount"), countHint = $("dfCountHint"),
      err = $("dfError"), send = $("dfSend"), sendText = $("dfSendText");
  var SUBJECTS = { physics: "Physics", chemistry: "Chemistry", math: "Math" };
  var SYLLABI = { "11": "11th", "12": "12th", JE: "Full JEE" };
  var target = null, timer = null, searchSeq = 0, chapSeq = 0, chapterData = null;

  function prettyChapter(name) {   // "units_dimensions" -> "Units Dimensions" (display only)
    return String(name).replace(/_/g, " ").replace(/(^|\s)(\S)/g, function (m, sp, c) { return sp + c.toUpperCase(); });
  }
  function radio(name) { var r = document.querySelector('input[name="' + name + '"]:checked'); return r ? r.value : null; }
  function showError(msg) { err.textContent = msg || ""; err.hidden = !msg; }

  // ---- chapters: same contract as practice.js (first option "" = all chapters) ----
  function selectedChapters() {
    return Array.from(select.selectedOptions).map(function (o) { return o.value; }).filter(Boolean);
  }
  function availableQuestions() {
    if (!chapterData) return 0;
    var chosen = selectedChapters();
    if (!chosen.length) return chapterData.total;
    return chapterData.chapters.reduce(function (sum, c) { return sum + (chosen.indexOf(c.chapter) >= 0 ? c.count : 0); }, 0);
  }
  // one extra question is kept back as the spare (used if both players skip a question)
  function maxQuestions() { return Math.max(0, Math.min(MAXQ, availableQuestions() - 1)); }
  function splitHint() {
    var k = selectedChapters().length, n = parseInt(countInput.value, 10);
    if (k < 2 || !(n >= 1)) return "";
    var lo = Math.floor(n / k);
    return " Split equally: " + (n % k ? lo + " or " + (lo + 1) : lo) + " from each of the " + k + " chapters.";
  }
  function updateLimits() {
    var max = maxQuestions(), n = parseInt(countInput.value, 10);
    countInput.max = String(Math.max(max, 1));
    if (max > 0 && n > max) countInput.value = String(max);
    if (chapterData && max > 0 && !(parseInt(countInput.value, 10) >= 1)) countInput.value = "1";
    if (!chapterData) countHint.textContent = "";
    else if (max === 0) countHint.textContent = "There are not enough questions for this choice yet.";
    else countHint.textContent = splitHint().trim();
    refresh();
  }
  function refresh() {
    var n = parseInt(countInput.value, 10);
    send.disabled = !(target && radio("subject") && radio("syllabus") && chapterData && maxQuestions() >= 1 && n >= 1);
    summary();
  }
  function summary() {
    var el = $("dfSum"), n = parseInt(countInput.value, 10), chosen = selectedChapters();
    if (!el) return;                       // the summary line is only cosmetic: never let it break the page
    el.replaceChildren();
    if (!chapterData) return;
    var parts = [target ? "You vs " + target : "Pick a player",
                 SUBJECTS[radio("subject")], SYLLABI[radio("syllabus")],
                 n >= 1 ? n + (n === 1 ? " question" : " questions") : "",
                 !chosen.length ? "all chapters, mixed" : chosen.length <= 2 ? chosen.map(prettyChapter).join(", ") : chosen.length + " chapters"];
    parts.filter(Boolean).forEach(function (t, i) {
      if (i) el.append(" \u00b7 ");
      var b = document.createElement("b"); b.textContent = t; el.appendChild(b);   // textContent only
    });
  }

  function loadChapters() {
    var subject = radio("subject"), syl = radio("syllabus"), my = ++chapSeq;
    chapterData = null; send.disabled = true;
    if (!subject || !syl) { select.replaceChildren(); updateLimits(); return; }
    fetch("/api/practice/chapters?subject=" + encodeURIComponent(subject) + "&syllabus=" + encodeURIComponent(syl), { credentials: "same-origin" })
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (d) {
        if (my !== chapSeq) return;                      // the player already changed the choice
        showError("");
        chapterData = d;
        var previous = selectedChapters();
        var opts = [new Option("All chapters", "")];
        d.chapters.forEach(function (c) { opts.push(new Option(c.chapter, c.chapter)); });
        select.replaceChildren.apply(select, opts);
        Array.from(select.options).forEach(function (o) { o.selected = o.value !== "" && previous.indexOf(o.value) >= 0; });
        if (!select.selectedOptions.length) select.options[0].selected = true;   // nothing left = all chapters
        updateLimits();
      })
      .catch(function () {
        if (my !== chapSeq) return;
        showError("Couldn't load the chapters. Check your connection and change a choice to try again.");
        updateLimits();
      });
  }
  select.addEventListener("change", updateLimits);
  countInput.addEventListener("input", updateLimits);
  countInput.addEventListener("change", function () {
    var n = parseInt(countInput.value, 10), max = Math.max(maxQuestions(), 1);
    countInput.value = String(isNaN(n) ? Math.min(5, max) : Math.min(max, Math.max(1, n)));
    updateLimits();
  });
  root.querySelectorAll(".df-sbtn").forEach(function (b) {
    b.addEventListener("click", function () {
      var n = parseInt(countInput.value, 10), max = Math.max(maxQuestions(), 1);
      if (isNaN(n)) n = by(b) > 0 ? 0 : 2;
      countInput.value = String(Math.min(max, Math.max(1, n + by(b))));
      updateLimits();
    });
  });
  function by(b) { return +b.getAttribute("data-by"); }
  document.querySelectorAll('input[name="subject"], input[name="syllabus"]').forEach(function (r) {
    r.addEventListener("change", function () { showError(""); loadChapters(); });
  });

  // ---- search ----
  function avatar(p, cls) {
    var av = document.createElement("span");
    av.className = cls; av.setAttribute("aria-hidden", "true");
    if (p.avatar) { var img = document.createElement("img"); img.src = p.avatar; img.alt = ""; img.loading = "lazy"; av.appendChild(img); }
    else av.textContent = p.username.charAt(0);
    return av;
  }
  function renderResults(list, emptyMsg, label) {
    results.replaceChildren();
    if (!list.length) { results.hidden = true; note.textContent = emptyMsg || ""; return; }
    note.textContent = label || "";
    list.forEach(function (p) {
      var li = document.createElement("li"), b = document.createElement("button");
      b.type = "button"; b.className = "df-row";
      var name = document.createElement("span"); name.className = "df-name"; name.textContent = p.username;   // textContent: no HTML injection
      var dot = document.createElement("span"); dot.className = "df-dot" + (p.online ? " on" : "");
      var st = document.createElement("small"); st.textContent = p.online ? "Online" : "Offline";
      b.append(avatar(p, "df-av"), name);
      if (p.following) { var tag = document.createElement("em"); tag.className = "df-tag"; tag.textContent = "Following"; b.appendChild(tag); }
      b.append(dot, st);
      b.addEventListener("click", function () { choose(p); });
      li.appendChild(b); results.appendChild(li);
    });
    results.hidden = false;
  }
  function runSearch() {
    var q = search.value.trim(), my = ++searchSeq;
    if (q && !/^[A-Za-z0-9_]{1,20}$/.test(q)) { results.hidden = true; note.textContent = "Usernames use letters, numbers and _ only."; return; }
    fetch("/api/players/search?q=" + encodeURIComponent(q), { credentials: "same-origin" })
      .then(function (r) { return r.ok ? r.json() : { players: [] }; })
      .then(function (d) {
        if (my !== searchSeq) return;
        if (q) renderResults(d.players || [], "No player with that name.", "");
        else renderResults(d.players || [], "", "People you follow");   // empty box: quick picks
      })
      .catch(function () { if (my === searchSeq) note.textContent = "Search failed. Try again."; });
  }
  search.addEventListener("input", function () { clearTimeout(timer); timer = setTimeout(runSearch, 250); });
  search.addEventListener("focus", function () { if (!target && results.hidden) runSearch(); });   // reopen when you come back
  function closeResults() { searchSeq++; clearTimeout(timer); results.hidden = true; note.textContent = ""; }
  document.addEventListener("pointerdown", function (e) { if (!box.contains(e.target)) closeResults(); });   // click / tap elsewhere
  box.addEventListener("focusout", function (e) { if (e.relatedTarget && !box.contains(e.relatedTarget)) closeResults(); });   // Tab away
  search.addEventListener("keydown", function (e) { if (e.key === "Escape") closeResults(); });

  function choose(p) {
    target = p.username;
    $("dfPickedName").textContent = p.username;
    $("dfPickedAv").replaceChildren(avatar(p, "df-av"));
    box.hidden = true; picked.hidden = false; results.hidden = true; note.textContent = ""; showError("");
    refresh();
  }
  $("dfChange").addEventListener("click", function () {
    target = null; picked.hidden = true; box.hidden = false; search.value = ""; note.textContent = ""; search.focus(); refresh();
  });

  // ---- send ----
  send.addEventListener("click", function () {
    showError("");
    var chapters = selectedChapters(), count = parseInt(countInput.value, 10);
    if (!target || !radio("subject") || !radio("syllabus")) return;
    if (!(count >= 1 && count <= MAXQ)) { showError("Pick 1 to " + MAXQ + " questions."); return; }
    send.disabled = true; sendText.textContent = "Sending...";
    fetch("/api/challenge/send", {
      method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to: target, subject: radio("subject"), syllabus: radio("syllabus"), num_questions: count, chapters: chapters })
    })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (res) {
        if (res.ok && res.d.url) { window.location.href = res.d.url; return; }   // the existing waiting lobby
        showError(res.d.error || "Couldn't send the invite. Try again.");
        sendText.textContent = "Challenge"; refresh();
      })
      .catch(function () { showError("Connection problem. Try again."); sendText.textContent = "Challenge"; refresh(); });
  });
  window.addEventListener("pageshow", function () { sendText.textContent = "Challenge"; refresh(); });   // Back button
  loadChapters();
})();
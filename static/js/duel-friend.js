// duel-friend.js -> static/js/duel-friend.js
// "Challenge friends": search ANY player (people you follow show up as quick picks), pick subject / syllabus /
// chapters and the number of questions (Random = the server draws 3 to 5, or exactly 3, 4 or 5), send the invite. The chapter picker is the same one solo practice uses
// (chapter-picker.js drives the hidden <select id="chapter" multiple>, exactly like practice.js).
// Server: GET /api/players/search?q=, GET /api/practice/chapters, POST /api/challenge/send (JSON).
(function () {
  "use strict";
  var root = document.getElementById("df");
  if (!root) return;
  var MIN_Q = 3, SPARE = 1;   // a duel needs its questions plus 1 spare (MAX_SKIPS on the server); Random needs MIN_Q + SPARE
  var $ = function (id) { return document.getElementById(id); };
  var search = $("dfSearch"), results = $("dfResults"), note = $("dfSearchNote"), picked = $("dfPicked"),
      box = $("dfSearchBox"), select = $("chapter"),
      err = $("dfError"), send = $("dfSend"), sendText = $("dfSendText"),
      linkBtn = $("dfLink"), linkText = $("dfLinkText");   // "Get a challenge link": no player needed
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
  function wantedCount() {   // 0 = Random
    var r = document.querySelector('input[name="count"]:checked');
    return r && r.value !== "random" ? parseInt(r.value, 10) : 0;
  }
  function enoughQuestions() { return availableQuestions() >= (wantedCount() || MIN_Q) + SPARE; }
  function updateLimits() {
    refresh();
  }
  function refresh() {
    send.disabled = !(target && radio("subject") && radio("syllabus") && chapterData && enoughQuestions());
    if (linkBtn) linkBtn.disabled = !(radio("subject") && radio("syllabus") && chapterData && enoughQuestions());
    sendNote();
  }
  function sendNote() {   // only says something when the choice has too few questions
    var el = $("dfPoolNote");
    if (el) el.textContent = (chapterData && !enoughQuestions())
      ? (wantedCount() ? "Not enough questions here for " + wantedCount() + ". Pick fewer questions or more chapters." : "There are not enough questions for this choice yet.") : "";
  }

  function loadChapters() {
    var subject = radio("subject"), syl = radio("syllabus"), my = ++chapSeq;
    chapterData = null; send.disabled = true; if (linkBtn) linkBtn.disabled = true;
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
  document.querySelectorAll('input[name="count"]').forEach(function (r) { r.addEventListener("change", function () { showError(""); refresh(); }); });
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
    var chapters = selectedChapters();
    if (!target || !radio("subject") || !radio("syllabus")) return;
    send.disabled = true; sendText.textContent = "Sending...";
    fetch("/api/challenge/send", {
      method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Object.assign({ to: target, subject: radio("subject"), syllabus: radio("syllabus"), chapters: chapters },
        wantedCount() ? { num_questions: wantedCount() } : {}))      // left out = Random
    })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (res) {
        if (res.ok && res.d.url) { window.location.href = res.d.url; return; }   // the existing waiting lobby
        showError(res.d.error || "Couldn't send the invite. Try again.");
        sendText.textContent = "Challenge"; refresh();
      })
      .catch(function () { showError("Connection problem. Try again."); sendText.textContent = "Challenge"; refresh(); });
  });
  // ---- challenge link: same settings, no player. The server makes a private lobby + a link and we go to the
  // waiting page, which shows the link to copy / share (POST /api/challenge/link, JSON: subject, syllabus, chapters).
  if (linkBtn) linkBtn.addEventListener("click", function () {
    showError("");
    if (!radio("subject") || !radio("syllabus")) return;
    linkBtn.disabled = true; linkText.textContent = "Making your link...";
    fetch("/api/challenge/link", {
      method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subject: radio("subject"), syllabus: radio("syllabus"), chapters: selectedChapters() })
    })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (res) {
        if (res.ok && res.d.url) { window.location.href = res.d.url; return; }
        showError(res.d.error || "Couldn't make the link. Try again.");
        linkText.textContent = "Get a challenge link"; refresh();
      })
      .catch(function () { showError("Connection problem. Try again."); linkText.textContent = "Get a challenge link"; refresh(); });
  });
  window.addEventListener("pageshow", function () { sendText.textContent = "Challenge"; if (linkText) linkText.textContent = "Get a challenge link"; refresh(); });   // Back button
  loadChapters();
})();
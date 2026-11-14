/* The Notebook page (/notebook): first your notebooks, then the saved questions of the one you open.
   Needs notebook.js (it provides the note dialog) loaded before it.
   All text from the server is put in with textContent (never innerHTML). */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var SUBJECT_NAME = { physics: "Physics", chemistry: "Chemistry", math: "Math" };
  var NOTE_HINT = "Why did you miss it? What should you remember?";
  var meta = { name_max: 40, note_max: 300 };
  var books = [];
  var loadId = 0;                       // a late answer for a page you already left is ignored

  function show(name) {
    ["booksScreen", "bookScreen"].forEach(function (id) { $(id).hidden = id !== name; });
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
  function plural(n) { return n + (n === 1 ? " question" : " questions"); }
  function currentId() {
    var m = /^#book-(\d+)$/.exec(location.hash);
    return m ? parseInt(m[1], 10) : null;
  }

  /* ---------------------------------------------------------------- 1. your notebooks */
  function loadBooks() {
    var my = ++loadId;
    return api("/api/notebooks").then(function (res) {
      if (my !== loadId) return;
      $("nbLoading").hidden = true;
      if (res.status !== 200) { showError("Couldn't load your notebooks. Reload the page to try again."); return; }
      showError("");
      books = res.data.notebooks || [];
      meta.name_max = res.data.name_max || meta.name_max;
      meta.note_max = res.data.note_max || meta.note_max;
      renderBooks();
      show("booksScreen");
    }).catch(function () { if (my === loadId) { $("nbLoading").hidden = true; showError("Connection problem. Reload the page to try again."); } });
  }

  function renderBooks() {
    var box = $("bookList");
    box.textContent = "";
    books.forEach(function (b) {
      var a = el("a", "nb-bookcard");
      a.href = "#book-" + b.id;
      a.appendChild(el("span", "nb-bookcard-name", b.name));
      a.appendChild(el("span", "nb-bookcard-n", plural(b.count)));
      box.appendChild(a);
    });
    $("bookHint").hidden = books.length === 0;
  }

  function setupNewForm() {
    var plus = $("newBtn"), form = $("newForm"), inp = $("newName"), mk = $("newCreate"), err = $("newErr");
    inp.maxLength = meta.name_max;
    plus.addEventListener("click", function () { plus.hidden = true; form.hidden = false; inp.focus(); });
    $("newCancel").addEventListener("click", function () { form.hidden = true; plus.hidden = false; inp.value = ""; err.textContent = ""; });
    function create() {
      var name = inp.value.trim();
      if (!name) { err.textContent = "Give it a name."; inp.focus(); return; }
      mk.disabled = true; err.textContent = "";
      api("/api/notebooks", { name: name }).then(function (res) {
        mk.disabled = false;
        if (res.status === 201 && res.data.notebook) {
          books.push(res.data.notebook);
          renderBooks();
          inp.value = ""; form.hidden = true; plus.hidden = false;
        } else {
          err.textContent = res.status === 409 ? (res.data.error === "full" ? "You have too many notebooks." : "You already have a notebook with that name.")
                                               : "Couldn't create it. Try again.";
        }
      }).catch(function () { mk.disabled = false; err.textContent = "Couldn't create it. Try again."; });
    }
    mk.addEventListener("click", create);
    inp.addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); create(); } });
  }

  /* ---------------------------------------------------------------- 2. one notebook */
  function loadBook(id) {
    var my = ++loadId;
    showError("");
    return api("/api/notebook?status=all&notebook=" + id).then(function (res) {
      if (my !== loadId) return;
      $("nbLoading").hidden = true;
      if (res.status !== 200) { showError("Couldn't load this notebook. Reload the page to try again."); return; }
      var d = res.data;
      books = d.notebooks || books;
      meta.note_max = d.note_max || meta.note_max;
      var book = null;
      books.forEach(function (b) { if (b.id === id) book = b; });
      if (!book) { location.hash = ""; return; }           // not one of mine
      $("bookTitle").textContent = book.name;
      $("bookCount").textContent = plural(d.entries.length);
      var box = $("entries");
      box.textContent = "";
      $("emptyMsg").hidden = d.entries.length > 0;
      d.entries.forEach(function (e) { box.appendChild(entryCard(e, id)); });
      show("bookScreen");
      window.scrollTo(0, 0);
    }).catch(function () { if (my === loadId) { $("nbLoading").hidden = true; showError("Connection problem. Reload the page to try again."); } });
  }

  function entryCard(e, bookId) {
    var card = el("section", "card nb-entry");
    var head = el("div", "nb-meta");
    head.appendChild(el("span", "grow", (SUBJECT_NAME[e.subject] || e.subject) + " \u00b7 " + e.chapter));
    card.appendChild(head);

    var board = el("div", "board");
    var img = el("img", "nb-img"); img.src = e.image; img.alt = "Saved question"; img.loading = "lazy";
    board.appendChild(img);
    card.appendChild(board);

    var noteText = el("p", "nb-notetext");
    function showNote() { noteText.textContent = e.note || ""; noteText.hidden = !e.note; noteBtn.textContent = e.note ? "Edit note" : "Add a note"; }

    var acts = el("div", "nb-actions");
    var noteBtn = el("button", "nb-notebtn");
    noteBtn.type = "button"; noteBtn.setAttribute("aria-haspopup", "dialog");
    noteBtn.addEventListener("click", function () {
      window.Notebook.editNote({
        title: "Your note", value: e.note || "", max: meta.note_max, placeholder: NOTE_HINT, saveLabel: "Save",
        onSave: function (v) {
          return api("/api/notebook/" + e.id + "/note", { note: v }).then(function (res) {
            if (res.status !== 200) return res.status === 400 ? "That note is too long." : "Couldn't save the note. Try again.";
            e.note = res.data.note || ""; showNote(); return true;
          });
        },
        onClose: function () { noteBtn.focus(); }
      });
    });
    var rm = el("button", "nb-removebtn", "Remove");
    rm.type = "button";
    var armed = 0;
    rm.addEventListener("click", function () {
      if (Date.now() > armed) {                         // first tap: ask again
        armed = Date.now() + 4000; rm.textContent = "Tap again to remove";
        setTimeout(function () { if (Date.now() >= armed) rm.textContent = "Remove"; }, 4100);
        return;
      }
      rm.disabled = true;
      api("/api/notebook/toggle", { question_id: e.question_id, saved: false }).then(function (res) {
        if (res.status === 200) loadBook(bookId);
        else { rm.disabled = false; rm.textContent = "Couldn't remove. Try again."; armed = 0; }
      }).catch(function () { rm.disabled = false; rm.textContent = "Couldn't remove. Try again."; armed = 0; });
    });
    acts.appendChild(noteBtn); acts.appendChild(rm);
    card.appendChild(noteText);
    card.appendChild(acts);
    showNote();
    return card;
  }

  /* ---------------------------------------------------------------- routing: #book-12 = that notebook */
  function route() {
    var id = currentId();
    if (id == null) loadBooks(); else loadBook(id);
  }

  document.addEventListener("DOMContentLoaded", function () {
    setupNewForm();
    $("backBtn").addEventListener("click", function () { location.hash = ""; });
    window.addEventListener("hashchange", route);
    // coming back with the Back button: show the current counts, not a stale page
    window.addEventListener("pageshow", function (ev) { if (ev.persisted) route(); });
    route();
  });
})();
